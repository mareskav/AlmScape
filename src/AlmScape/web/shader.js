import { MOST_PIECES } from './birds.js';
import { MOST_PARTS } from './deer.js';

export const vertex = `#version 300 es
void main() {
  // One triangle that covers the screen.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// The sky is squeezed to show more of it than the lens would: 220 degrees across, centred on the view.
export const ACROSS = 220;            // degrees over the width of the screen
export const HIGH = 65 / 0.55;        // degrees over the height of the screen

// What the scenery and the stars share.
const common = `#version 300 es
precision highp float;

uniform vec2 uSize;
uniform float uHeading;
uniform float uTime;
uniform vec2 uSun;        // position in screen space, x 0..1, y 0..1
uniform vec2 uMoon;
uniform float uSunAlt;    // degrees
uniform float uSunAz;
uniform float uMoonAlt;
uniform float uMoonAz;
uniform float uMoonLit;   // 0..1
uniform float uStars;     // 1 when there is a catalogue of real stars
uniform mat3 uStarMatrix; // equatorial J2000 to east, north, up
uniform mat3 uGalactic;   // east, north, up to galactic

// Weather, see weather.js. Amounts are 0..1.
uniform float uCloud;
uniform float uHigh;      // how much of the sky the high, thin cloud covers, 0..1
uniform vec2 uDeck;       // the base of the low cloud in metres above sea level, and how much it hides above it
uniform float uFog;
uniform float uRain;
uniform float uSnow;
uniform float uStorm;
uniform float uReeds;     // up to so many metres above the lake there is reed, not trees
uniform float uFields;    // 1 in farmed country, where the open ground is a patchwork of fields
uniform float uCrags;     // 1 where snow lies on the ledges and in the gullies of great walls, see scene/build.py
uniform float uFalls;     // 1 where what is built includes pools and falling water, marked in the relief picture
uniform float uStream;    // 1 where a stream full of foam runs towards the eye
uniform float uWind;      // km/h across the picture, positive to the right
uniform float uSquall;    // km/h the gusts reach above the mean wind
uniform float uFallen;    // metres the snowflakes have gone
uniform float uDrift;     // how far the clouds have moved

// Effects the user can switch off, 0 or 1.
uniform float uReflections;
uniform float uPrecipitation;
uniform float uMist;
uniform float uRags;      // how much torn cloud drifts around the mountains, 0..1
uniform float uLightning;
uniform float uSway;         // only the trees in front move
uniform vec4 uGrove;       // trees too small in the picture to be drawn apart, which stir: an ellipse's middle and half axes
uniform float uShelter;      // how much calmer a lake among hills lies, 0..1

// Season, see seasons.js.
uniform vec3 uSeason;     // spring, autumn, winter, 0..1
uniform float uSnowLine;  // metres above sea level
uniform float uGround;    // snow lying at the place of the weather report, 0..1

// The prerendered mountains, see scene/build.py.
uniform sampler2D uNormal;
uniform sampler2D uData;
uniform sampler2D uShadow;
uniform sampler2D uRelief;
uniform sampler2D uPaint;     // the colours of the buildings
uniform sampler2D uFlow;      // the way of a stream, see flowing()
uniform sampler2D uWash;      // and where it meets its rocks, see washed() in scene/oirase.py
uniform float uTanHalf;   // tangent of half the horizontal field of view
uniform vec3 uWater;      // how much of the light deep water sends back
uniform float uLake;      // metres above sea level
uniform vec2 uBreeze;     // the wind in km/h, to the right and away from the camera
uniform vec3 uRun;       // see run in main.js
uniform vec2 uGusts;      // the way the shadows of the clouds have come
uniform vec2 uFetch;      // which way the waves run, 1 long: they turn long after the wind
uniform vec2 uAir;        // metres the air has moved, to the right and away: what it carries is found that far back
uniform float uHorizon;   // height of the horizon in the pictures, 0..1
uniform float uCloudBase; // where the clouds reach the land: the horizon, or lower where the far land ends under it
uniform vec4 uRooms;      // the grid of a building's windows, see LIGHTS in scene/buildings.py
uniform vec4 uVigil;      // the middle and half sizes of the part of the picture where every window is lit
uniform vec2 uLean;
uniform vec4 uGlowAt[4];
uniform vec3 uGlowColor[4];
uniform vec3 uSea;        // of an open sea: its swell, 0..1 and more than 0, how many metres out its bottom is out of sight, and its surf
uniform vec3 uShallow;    // the colour of its shallows, as uWater
uniform float uTropic;    // 1 on a coast of sand and palms, where nothing ever freezes or turns yellow
uniform vec3 uRock;       // the colour of the rock there
uniform vec3 uSand;       // and of the sand
uniform float uShade;     // the azimuth at which the shadows in the pictures are looked up, see main.js
uniform float uFrozen;    // how much of the lake is under ice, 0..1
uniform float uShore;     // under it what is not land is water: the horizon, or 0 where there is no lake
uniform float uCameraZ;   // metres above sea level

const float PICTURE = 1.6;    // width / height of the pictures
const float FAR = 25000.0;

// How hard a wind in km/h pushes a plant, -1..1: hardly in a light air, with the square of its speed in a breeze, and ever
// less after that, for in a gale the leaves fold and the stalks lie down.
float push(float wind) {
  return wind * abs(wind) / (wind * wind + 500.0);
}

// Integer hash: no visible repetition at large coordinates. Arguments are whole numbers or lattice corners.
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 2654435761u;
  n ^= n >> 16u;
  n *= 2246822519u;
  return float(n >> 8u) / 16777216.0;
}

float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;       // fract() may round into another cell than floor(), and leave a speck
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p, int octaves) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    v += a * noise(p);
    p = mat2(1.62, 1.22, -1.22, 1.62) * p + 17.1;   // turned, or the lattice would show
    a *= 0.5;
  }
  return v;
}

float fbm(vec2 p) {
  return fbm(p, 5);
}

// How much the sky is closed.
float overcast() {
  return smoothstep(0.55, 0.95, uCloud);
}

// Drifting clouds, more and lower the more of the sky they cover. x: coverage, y: shape; q is the place in the noise.
vec2 clouds(vec2 uv, out vec2 q) {
  float lift = 0.55 / (0.22 + max(uv.y - uCloudBase, 0.0));
  // They lie on a plane overhead, so they get flatter towards the horizon.
  q = vec2((uv.x - 0.5) * uSize.x / uSize.y * (0.5 + 1.5 * lift) - uDrift, lift * 2.6);
  q += 0.30 * fbm(q * 1.9 + 9.0, 3);
  float shape = fbm(q * 1.25, 7);
  float from = mix(0.72, 0.24, uCloud);
  float cloud = smoothstep(from, from + mix(0.17, 0.3, uCloud), shape);
  return vec2(cloud * smoothstep(mix(0.45, 0.2, uCloud), 0.7, uv.y) * smoothstep(0.0, 0.15, uCloud), shape);
}

// The faintest stars the eye makes out against twilight and moonlight, as a magnitude.
float faintest() {
  return min(6.8, -0.62 * uSunAlt - 2.2) - 2.0 * uMoonLit * smoothstep(-2.0, 15.0, uMoonAlt);
}

// The pictures cover the screen, anchored at the bottom: wide screens lose sky, narrow ones the sides.
vec2 pictureScale() {
  float ratio = uSize.x / uSize.y / PICTURE;
  return ratio > 1.0 ? vec2(1.0, 1.0 / ratio) : vec2(ratio, 1.0);
}
`;

// What the scenery and the trees in front of it share besides: light, precipitation and the final look.
const lighting = `
vec3 direction(float altitude, float azimuth) {
  float a = radians(altitude), z = radians(azimuth);
  return vec3(sin(z) * cos(a), cos(z) * cos(a), sin(a));   // east, north, up
}

vec3 greyColor(float day) {
  // Full of falling snow it is paler and has no colour.
  return mix(vec3(0.050, 0.060, 0.085), mix(vec3(0.58, 0.62, 0.68), vec3(0.66, 0.675, 0.70), uSnow), day) * (1.0 - 0.3 * uRain - 0.15 * uStorm);
}

// A short single flash every few seconds of a thunderstorm, never a flicker.
float lightning() {
  float slot = floor(uTime / 7.0);
  float chance = hash(vec2(slot, 3.0));
  float since = uTime - slot * 7.0 - chance * 5.0;
  return uLightning * uStorm * step(0.45, chance) * step(0.0, since) * exp(-since * 7.0);
}

// A crooked line: straight pieces with a corner every 1 / pieces, around zero.
float kink(float y, float pieces, float seed) {
  float at = y * pieces;
  return mix(hash(vec2(floor(at), seed)), hash(vec2(floor(at) + 1.0, seed)), fract(at)) - 0.5;
}

float crooked(float y, float seed) {
  return 0.14 * kink(y, 7.0, seed) + 0.055 * kink(y, 23.0, seed + 1.0) + 0.016 * kink(y, 71.0, seed + 2.0);
}

// The channel seen in most flashes, from the clouds down behind the mountains, with a branch that dies out.
// p: the point of the sky in heights of the picture. Returns its light, 0..1 and a faint glow around.
float bolt(vec2 p, float aspect) {
  float slot = floor(uTime / 7.0);
  float flash = lightning();
  if (flash <= 0.02 || hash(vec2(slot, 11.0)) < 0.25) return 0.0;   // the others stay inside the clouds
  float seed = slot * 8.0;                                          // whole numbers, their own for every flash
  float start = (0.08 + 0.84 * hash(vec2(slot, 17.0))) * aspect;
  float trunk = abs(p.x - start - crooked(p.y, seed));

  float from = 0.68 + 0.18 * hash(vec2(slot, 23.0));
  float down = from - p.y;
  float side = hash(vec2(slot, 29.0)) < 0.5 ? -1.0 : 1.0;
  float fork = abs(p.x - start - crooked(from, seed) - side * 0.7 * down - crooked(p.y, seed + 3.0) + crooked(from, seed + 3.0));
  float reach = step(0.0, down) * (1.0 - smoothstep(0.05, 0.18, down));

  float pixel = 1.0 / uSize.y;
  float line = smoothstep(2.5 * pixel, 0.5 * pixel, trunk) + 0.6 * reach * smoothstep(1.8 * pixel, 0.3 * pixel, fork);
  float glow = 0.30 * exp(-trunk * 70.0) + 0.15 * reach * exp(-fork * 90.0);
  return min(line + glow, 1.0) * min(3.0 * flash, 1.0) * (1.0 - smoothstep(0.9, 1.02, p.y)) * (1.0 - 0.7 * uFog);
}

vec3 horizonColor(float day, float dusk) {
  vec3 horizon = mix(vec3(0.085, 0.135, 0.240), vec3(0.75, 0.805, 0.855), day);
  horizon = mix(horizon, vec3(0.98, 0.49, 0.26), dusk * 0.85 * (1.0 - overcast()));
  return mix(horizon, greyColor(day) * 1.1, max(overcast(), uFog));
}

// Light spreads inside snow, which softens the edge between light and shade.
float sunFacing(vec3 n, float snow) {
  return max((dot(n, direction(max(uSunAlt, 2.0), uSunAz)) + 0.35 * snow) / (1.0 + 0.35 * snow), 0.0);
}

vec3 sunColor() {
  return mix(vec3(1.25, 0.60, 0.32), vec3(1.58, 1.46, 1.26), smoothstep(0.0, 25.0, uSunAlt));
}

// All the light on a surface with the normal n: Sun, sky, Moon and lightning. sun: share of the sunlight that gets there,
// open: share of the sky it sees.
vec3 illumination(vec3 n, float sun, float open, float snow, float day, float dusk) {
  vec3 light = sunColor() * sun * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - 0.9 * overcast());
  vec3 ambient = mix(vec3(0.12, 0.17, 0.31), vec3(0.88, 0.90, 0.94), day);
  ambient = mix(ambient, vec3(0.42, 0.32, 0.38), dusk * 0.6);
  ambient = mix(ambient, vec3(dot(ambient, vec3(0.333))) * 1.15, overcast()) * (1.0 - 0.2 * uRain);
  vec3 fill = normalize(vec3(-direction(max(uSunAlt, 2.0), uSunAz).xy, 0.55));
  // Snow in the shade shows the blue of the sky.
  vec3 bounce = ambient * mix(vec3(1.0), vec3(0.91, 0.97, 1.09), snow * (1.0 - overcast()));
  light += bounce * open * (0.40 + 0.35 * n.z + 0.45 * max(dot(n, fill), 0.0));
  float moonUp = smoothstep(-2.0, 5.0, uMoonAlt);
  // Partly from the whole sky, or what turns away from the Moon is lost in the dark.
  light += vec3(0.30, 0.41, 0.66) * moonUp * uMoonLit * (1.0 - day) * (1.0 - 0.85 * overcast())
    * (0.6 * open + 0.8 * max(dot(n, direction(max(uMoonAlt, 5.0), uMoonAz)), 0.0));
  return light + lightning() * 1.2 * (0.4 + 0.6 * n.z);
}

// What snow sends back of the light. Less than it does, or in the sun it would be plain white like paper.
vec3 snowWhite() {
  return vec3(0.615, 0.635, 0.665) * (1.0 + 0.16 * overcast());
}

// The surface of the snow close by: slope to the right and away, and brightness. All are around 0. Turned and in
// two sizes, or the tiles would show. q is in tiles.
uniform sampler2D uSnowGrain;
vec3 snowGrain(vec2 q) {
  vec3 fine = texture(uSnowGrain, q).rgb - 0.5;
  vec3 coarse = texture(uSnowGrain, mat2(0.29, 0.09, -0.09, 0.29) * q + 0.37).rgb - 0.5;
  return fine + 0.8 * coarse;
}

// Height of the snow blown into drifts on a flat, around 0.5.
float drifts(vec2 g) {
  return 0.6 * noise(g / 55.0) + 0.27 * noise(g / 17.0 + 5.0) + 0.13 * noise(g / 5.0);
}

// Falling streaks in up to three depths, the nearest first. p is in screen heights.
float rainfall(vec2 p, int depths) {
  float sum = 0.0;
  for (int i = 0; i < depths; i++) {
    float s = 1.0 + float(i) * 0.9;
    vec2 g = vec2((p.x - p.y * (uWind * 0.014 + 0.012 * float(i))) * 95.0 * s, p.y * 5.0 * s);
    float column = hash(vec2(floor(g.x), float(i) + 50.0));
    g.y = g.y * (0.7 + 0.6 * column) + uTime * (11.0 + 5.0 * column) + column * 70.0;
    vec2 f = fract(g);
    float drop = hash(floor(g) + float(i) * 31.0);
    // No two are alike: where in the column, how long, how bright.
    float some = fract(drop * 57.0);
    sum += step(1.0 - 0.34 * uRain, drop) * (0.25 + 0.75 * some) * smoothstep(0.10, 0.0, abs(f.x - 0.2 - 0.6 * fract(drop * 91.0)))
      * smoothstep(0.0, 0.25, f.y) * smoothstep(0.35 + 0.6 * some, 0.2, f.y) / sqrt(s);
  }
  return sum;
}

// Flakes at up to six distances, the nearest first, all in metres, so that size, speed and blur fit together: rare soft
// smears close by, dots farther on, and a fine curtain that gives more depth than any single flake. p is in screen heights.
float snowfall(vec2 p, int depths) {
  // Metres a second. Between trees and slopes there is less wind than in the report; gusts carry all flakes alike.
  vec2 mean = vec2(uWind * 0.08, -0.85);    // as in main.js
  float pace = length(mean), gusty = 0.10 + 0.012 * abs(uWind) + 0.02 * uSquall;
  vec2 along = mean / pace, across = vec2(-along.y, along.x);
  vec2 swing = uTime * vec2(0.43, 1.07) + vec2(0.0, 2.0);
  vec2 blown = gusty * vec2(dot(sin(swing), vec2(1.0, 0.5) / vec2(0.43, 1.07)), 0.25 * sin(swing.y));
  vec2 gust = gusty * vec2(dot(cos(swing), vec2(1.0, 0.5)), 0.27 * cos(swing.y));
  vec2 speed = vec2(dot(gust, across), pace + dot(gust, along));

  // It comes in curtains that drift by: thicker here, thinner there.
  float waves = 0.5 + noise(vec2(dot(p, across) * 5.0, dot(p, along) * 1.7 - uFallen * 0.05));
  float sum = 0.0, z = 1.1, size = 0.33;    // distance, and of the cells that hold a flake each
  for (int i = 0; i < depths; i++, z *= 1.7, size *= 0.77) {
    float f = float(i), tall = 0.75 * z;    // metres over the height of the screen
    vec2 at = p * tall - blown;
    // Eddies take neighbours along together.
    at += 0.07 * sin(at.yx * vec2(2.3, 1.9) + uTime * vec2(0.8, -0.6) + f * 2.0);
    vec2 g = vec2(dot(at, across), dot(at, along)) / size + f * 17.3;
    // No two columns fall alike, or the grid would show.
    float own = hash(vec2(floor(g.x), f + 50.0));
    g.y += own * 40.0 - uFallen * (0.8 + 0.4 * own) / size;
    vec2 cell = floor(g);
    float h = hash(cell + f * 13.0);
    float there = smoothstep(0.0, 0.1, uSnow * waves * 1.15 - h);
    if (there <= 0.0) continue;
    float k = hash(cell + 71.0);
    // Most are small, clumps of many crystals are rare and come with heavy snow.
    float flake = mix(0.0020, 0.0028, uSnow) + 0.0055 * k * k * k * (0.4 + 0.6 * uSnow);
    // Out of focus close by; far away no smaller than a pixel but fainter.
    float radius = max(flake + 0.0025, 0.9 * tall / uSize.y);
    // Each flutters in its own way.
    float beat = uTime * (1.2 + 2.0 * k) + h * 400.0;
    vec2 centre = 0.5 + 0.44 * (fract(vec2(k, h) * vec2(97.0, 391.0)) - 0.5) + min(0.03 / size, 0.10) * vec2(sin(beat), 0.6 * sin(beat * 1.3));
    vec2 d = (g - cell - centre) * size;
    // Drawn out by its way while the shutter is open, this is half of it.
    vec2 way = (speed + vec2(0.35 * cos(beat), 0.0)) * 0.0075;
    way *= min(1.0, 0.25 * size / length(way));
    float share = clamp(dot(d, way) / dot(way, way), -1.0, 1.0);
    float off = length(d - way * share) / radius + 0.5 * share * share;
    if (off > 1.7) continue;
    // Clumps, no round dots.
    if (i < 3) off *= 1.0 + 0.8 * (noise(d / radius * 1.6 + h * 90.0) - 0.5);
    // Turning, it catches more and less light.
    float turn = 0.82 + 0.18 * sin(uTime * (1.5 + 2.0 * k) + h * 900.0);
    sum += there * turn * smoothstep(1.35, 0.0, off) * min(1.9 * flake / radius, 1.0) * sqrt(radius / (radius + length(way)));
  }
  // Beyond them single flakes no longer show, only their curtains.
  if (depths > 4) sum += 0.22 * uSnow * waves;
  return sum;
}

// The look of an HDR photograph: open shadows, richer contrast and colour. At night only the land gets it,
// as in a long exposure; the sky keeps its real darkness.
vec3 grade(vec3 col, float land, float day) {
  float l = max(dot(col, vec3(0.25, 0.65, 0.10)), 1e-4);
  float open = l * (1.0 + mix(1.5, 1.0, day) * land * exp(-6.0 * l)) * (1.0 + 0.05 * day);
  float s = min(open, 1.0);
  open += 0.9 * day * s * (1.0 - s) * (s - 0.62);   // contrast, around the tone of snow in the shade
  col *= open / l;
  // Pale colours gain more than those already strong; none under a grey sky, and in the dark little colour is left.
  float strong = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  return max(mix(vec3(open), col, mix(1.0 - 0.45 * land, 0.94 + 0.08 * (1.0 - min(strong * 1.6, 1.0)) * (1.0 - overcast()), day)), 0.0);
}

// Rain and snow in front of something, in as many depths as there is room for before it.
// lamps: the light of buildings there.
vec3 precipitation(vec3 col, int streaks, int flakes, float day, vec3 lamps) {
  vec2 p = gl_FragCoord.xy / uSize.y;
  if (uPrecipitation * uRain > 0.0) col = mix(col, mix(vec3(0.25, 0.30, 0.40), vec3(0.78, 0.81, 0.85), day), min(rainfall(p, streaks), 1.0) * 0.24);
  // No brighter than the sky that lights them: clear before a dark wood, hardly to be seen against the clouds.
  if (uPrecipitation * uSnow > 0.0) col = mix(col, mix(vec3(0.21, 0.235, 0.29), vec3(0.86, 0.88, 0.91), day) + lamps, min(snowfall(p, flakes), 1.0) * 0.9);
  return col;
}

vec3 finish(vec3 col, float land, float day) {
  col = grade(col, land, day);
  // Highlights roll off instead of clipping, and a little noise hides the banding of smooth gradients.
  vec3 over = max(col - 0.70, 0.0);
  col = min(col, 0.70) + 0.30 * (1.0 - exp(-over / 0.42));
  // As through a lens, the corners get a little less light.
  vec2 off = gl_FragCoord.xy / uSize - 0.5;
  col *= 1.0 - 0.6 * dot(off, off) * dot(off, off);
  return col + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 91.0) - 1.0) / 255.0;
}
`;

// Where things are in the picture, and the air before them.
const air = `
// The view ray through a point of the pictures: x right, y ahead, z up.
vec3 ray(vec2 t) {
  return vec3((t.x - 0.5) * 2.0 * uTanHalf, 1.0, (t.y - uHorizon) * 2.0 * uTanHalf / PICTURE);
}

float metres(float encoded) {
  return 10.0 * exp(encoded * log(FAR / 10.0));
}

// The share of the sunlight that the mountains let through.
float sunlight(vec3 shadows) {
  return uShade < 180.0
    ? mix(shadows.r, shadows.g, smoothstep(105.0, 180.0, uShade))
    : mix(shadows.g, shadows.b, smoothstep(180.0, 255.0, uShade));
}

// How much of a thing the low cloud on the land hides.
float inCloud(vec2 t, float away, float height) {
  if (uDeck.y <= 0.0) return 0.0;
  float torn = 320.0 * (fbm(vec2(t.x * 6.0 - uDrift * 2.0, t.y * 11.0), 4) - 0.5);
  float within = smoothstep(-60.0, 220.0, height - uDeck.x + torn)
    * (uCameraZ > uDeck.x ? 1.0 - smoothstep(500.0, 900.0, height - uDeck.x - torn) : 1.0);
  return uDeck.y * within * smoothstep(300.0, 1400.0, away);
}

// Air, mist and fog in front of something.
vec3 veil(vec3 lit, vec2 t, float away, float height, float day, float dusk) {
  // Low cloud on the land: what stands above its base is lost in it. Seen from above the base it is a belt, with
  // the summits clear over it, and from below land() lets the sky itself take the place of what is lost.
  if (uCameraZ > uDeck.x) {
    vec3 inside = mix(horizonColor(day, dusk), greyColor(day) * 1.15, 0.7);
    lit = mix(lit, inside, inCloud(t, away, height));
  }
  // The air scatters blue light the most: distant shadows turn blue before the sunlit parts fade.
  float off = abs(mod(uHeading + (t.x - 0.5) * 62.0 - uSunAz + 540.0, 360.0) - 180.0);
  float toward = exp(-off * off / 1800.0);
  vec3 cool = mix(vec3(0.085, 0.135, 0.240), vec3(0.60, 0.69, 0.79), day);
  vec3 haze = mix(horizonColor(day, dusk), cool, max(dusk * (0.85 - 0.6 * toward), 0.6 * day * (1.0 - dusk)) * (1.0 - max(overcast(), uFog))) * 0.95;
  // Most of it lies in the valleys.
  // Over wet lowland it is thick with moisture, and what is far off pales into the horizon.
  float damp = uReeds > 0.0 && uSea.x == 0.0 ? 6.0 : 0.0;
  float air = (away + damp * max(away - 500.0, 0.0)) * mix(1.25, 0.7, smoothstep(900.0, 2800.0, height));
  lit = mix(lit, haze, 1.0 - exp(-air * mix(vec3(3.8e-5, 5.0e-5, 6.8e-5), vec3(1.9e-4 + 3.8e-4 * uSnow * uSnow), max(uRain, uSnow))));
  float morning = exp(-pow((uSunAlt - 3.0) / 10.0, 2.0)) * step(uSunAz, 180.0);
  float mist = uMist * smoothstep(0.1, 0.5, uRags) * smoothstep(1100.0, 850.0, height) * smoothstep(400.0, 2500.0, away);   // none in dry air
  if (mist > 0.0) {
    mist *= smoothstep(0.35, 0.75, fbm(vec2(t.x * 7.0 - uDrift * 0.6, t.y * 26.0)));
    lit = mix(lit, haze * 1.05, mist * (0.12 + 0.68 * morning));
  }
  // Weather fog, thinner around the summits and thick on a plain by the sea, where nothing is far away.
  lit = mix(lit, haze, uFog * (1.0 - exp(-away / mix(350.0, 3000.0, smoothstep(30.0, 100.0, height)))) * mix(1.0, 0.6, smoothstep(1500.0, 3200.0, height)));
  return lit;
}

// Turned so that the wind blows along x.
vec2 downwind(vec2 place) {
  return vec2(dot(place, uFetch), dot(place, vec2(-uFetch.y, uFetch.x)));
}

// Where a gust is over the water, 0..1. The air carries them along, the small ones, which drag over the water, more slowly.
float flaws(vec2 place, float pace) {
  return 0.6 * noise((place - pace * uAir) / vec2(420.0, 640.0)) + 0.4 * noise((place - 0.7 * pace * uAir) / vec2(90.0, 210.0) + 31.0);
}

// The water at a place, in metres to the right and ahead: the waves there as slopes, how much of them is not lost
// in a pixel this tall, in metres, how steep they are and how rough the wind makes it.
vec4 ripples(vec2 place, float tall) {
  // Gusts wander over it with the wind and leave calm places between them.
  float speed = length(uBreeze);
  vec2 q = downwind(place);
  // Among hills the wind reaches the water weakened: its patches and waves wander more slowly.
  float pace = 1.0 - 0.8 * uShelter;
  float gust = flaws(place, pace);
  // Where a gust is, the water feels its full speed.
  float felt = speed + uSquall * smoothstep(0.45, 0.75, gust);
  float rough = smoothstep(0.25, 0.75, gust + 0.030 * (min(felt, 30.0) - 7.0) + 0.35 * uRain);
  // Waves of three lengths, as slopes. Those smaller than a pixel only blur the mirror image.
  // The long ones run faster, as on any deep water, and it takes a wind to raise them.
  float waves = 0.0, seen = 0.0, raised = 0.24 * smoothstep(8.0, 40.0, felt) - 0.11;
  float way = pace * (0.45 * uTime + 0.03 * uRun.x);
  for (int i = 0; i < 3; i++) {
    float size = 3.0 * pow(2.4, float(i));
    float shown = smoothstep(0.7, 2.5, size / tall) * (0.4 + raised * float(i - 1));
    if (shown > 0.0) waves += shown * (noise(vec2(q.x - way * sqrt(size), q.y * 0.5) / size + 9.0 * float(i)) - 0.5);
    seen += shown;
  }
  return vec4(waves, seen, mix(0.010, 0.055, rough), rough);
}

// The same for the open sea. The waves of the wind run over a swell that comes in from the horizon in long lines;
// both grow with the wind. crest: where they stand highest and may break.
vec4 swells(vec2 place, float tall, out float crest) {
  float speed = length(uBreeze), swell = uSea.x;
  vec2 q = downwind(place), s = vec2(dot(place, vec2(-0.34, -0.94)), dot(place, vec2(0.94, -0.34)));
  float gust = flaws(place, 1.0);
  // Their lines waver, and none runs all along the coast.
  s.x += 9.0 * noise(s / vec2(60.0, 38.0) + uTime * 0.02) + 2.5 * noise(s / 9.0 - uTime * 0.05);
  q.x += 2.0 * noise(q / 5.0 + 3.0);
  float waves = 0.0, seen = 0.0;
  crest = 0.0;
  float whole = 0.0;
  for (int i = 0; i < 7; i++) {
    float size = 0.28 * pow(2.25, float(i));
    float strength = (i < 3 ? 0.30 : 0.38) * min(1.0, (5.0 + 60.0 * swell) / size);
    float shown = smoothstep(0.6, 2.2, size / tall) * strength;
    if (shown > 0.0) {
      vec2 p = i < 5 ? q : s;
      float wave = noise(vec2(p.x - uTime * 1.6 * sqrt(size), p.y * (i < 5 ? 0.55 : 0.32)) / size + 9.0 * float(i)) - 0.5;
      waves += shown * wave;
      if (i > 2 && i < 6) crest += shown * wave;
    }
    seen += shown;
    whole += strength;
  }
  float rough = smoothstep(0.0, 0.8, swell) * (0.6 + 0.8 * gust);
  return vec4(waves, seen / whole, mix(0.026, 0.110, rough) + 0.015 * uRain, min(rough, 1.0));
}

// Foam as lace: covers the given share of the water, or evenly so where a pixel is too tall to show it.
float lace(vec2 place, float share, float tall) {
  if (share < 0.01) return 0.0;
  vec2 p = place + 1.1 * vec2(noise(place * 0.8 + uTime * 0.13), noise(place * 0.8 + 40.0 - uTime * 0.11));
  // Threads around bubbles of several sizes.
  vec3 threads = 1.0 - abs(2.0 * vec3(noise(p * 0.9), noise(p * 2.3 + 7.0), noise(p * 6.1 + 19.0)) - 1.0);
  float close = dot(threads * threads, vec3(0.42, 0.34, 0.24));
  return mix(smoothstep(0.95 - share, 1.45 - share, close), share * 0.6, smoothstep(0.5, 2.5, tall));
}
`;

// The scenery, or only the lakes in it. In one program the mirror would slow down every pixel, not only those of the water.
const scenery = lakes => `${common}${lighting}${air}
const bool LAKES = ${lakes};
out vec4 color;

// The band of the Milky Way where it really is; its clouds and dark lanes are made up.
float milkyWay(vec2 uv) {
  float altitude = (uv.y - uHorizon) * float(${HIGH});
  vec3 g = uGalactic * direction(altitude, uHeading + (uv.x - 0.5) * float(${ACROSS}));
  float longitude = atan(g.y, g.x);
  float centre = 0.5 + 0.5 * cos(longitude);
  // Longitude jumps at the far side, where the noise fades out.
  float clumps = mix(0.5, fbm(vec2(longitude * 7.0, g.z * 16.0) + 40.0), smoothstep(0.0, 0.1, centre));
  float width = 0.10 + 0.10 * pow(centre, 8.0);
  float cygnus = (longitude - 1.3) / 0.35;
  float band = exp(-g.z * g.z / (width * width)) * (0.25 + 0.75 * centre * centre + 0.35 * exp(-cygnus * cygnus));
  // The dark lane from Cygnus to the centre.
  float lane = (g.z - 0.02 - 0.12 * (clumps - 0.5)) / 0.035;
  band *= 1.0 - 0.6 * exp(-lane * lane) * smoothstep(0.35, 0.7, centre);
  return band * (0.35 + 1.5 * clumps * clumps) * smoothstep(0.0, 25.0, altitude);
}

// How much of the disc of the Moon shows: less than all of it where the water mirrors the sky.
float moonInWater = 1.0;

vec3 skyAt(vec2 uv, float day, float dusk) {
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  vec3 zenith = mix(vec3(0.020, 0.038, 0.095), vec3(0.27, 0.45, 0.69), day);
  vec3 sky = mix(horizonColor(day, dusk), zenith, pow(clamp((uv.y - 0.3) / 0.7, 0.0, 1.0), 0.8));

  if (uStars > 0.0) {
    // The stars themselves are drawn afterwards, see starVertex.
    float dark = smoothstep(4.2, 6.6, faintest());
    if (dark > 0.0) sky += vec3(0.082, 0.088, 0.110) * dark * milkyWay(uv);
  } else if (uSunAlt < -4.0) {
    // Without the catalogue: stars at random.
    vec2 grid = p * 150.0;
    vec2 cell = floor(grid);
    float magnitude = pow(hash(cell + 11.0), 7.0);
    vec2 at = 0.25 + 0.5 * vec2(hash(cell + 23.0), hash(cell + 37.0));
    float pixel = 150.0 / uSize.y;
    float star = step(0.88, hash(cell)) * (0.22 + 1.2 * magnitude) * exp(-pow(length(fract(grid) - at) / (pixel * (0.75 + 0.7 * magnitude)), 2.0));
    float twinkle = 0.65 + 0.35 * sin(uTime * 2.0 + hash(floor(grid) + 5.0) * 40.0);
    sky += star * twinkle * smoothstep(-4.0, -12.0, uSunAlt) * smoothstep(0.25, 0.55, uv.y)
      * (1.0 - smoothstep(0.2, 0.8, uCloud));
  }

  // Sun and its glow.
  vec2 sun = vec2(uSun.x * aspect, uSun.y);
  float ds = distance(p, sun);
  vec3 sunColor = mix(vec3(1.0, 0.55, 0.25), vec3(1.0, 0.96, 0.86), smoothstep(0.0, 25.0, uSunAlt));
  float sunUp = smoothstep(-6.0, 0.0, uSunAlt);
  sky += sunColor * sunUp * (0.30 * exp(-ds * 5.0) + 0.55 * exp(-ds * 22.0)) * (1.0 - 0.9 * overcast());

  // Haze whitens the sky for a long way around the Sun.
  sky = mix(sky, vec3(0.82, 0.85, 0.88), 0.30 * exp(-ds * 2.2) * sunUp * day * (1.0 - overcast()));

  // Moon: a sphere lit from the direction of the Sun.
  vec2 moon = vec2(uMoon.x * aspect, uMoon.y);
  vec2 md = (p - moon) / 0.019;
  float r2 = dot(md, md);
  float moonUp = smoothstep(-2.0, 2.0, uMoonAlt);
  if (r2 < 1.0 && moonUp > 0.0) {
    vec3 n = vec3(md, sqrt(1.0 - r2));
    float phase = acos(clamp(2.0 * uMoonLit - 1.0, -1.0, 1.0));
    // Along the sky and not across the screen: the shorter way to a Sun below the horizon may lead off its other side.
    vec3 sunward = direction(uSunAlt, uSunAz);
    vec2 toSun = normalize(vec2(dot(sunward, direction(0.0, uMoonAz + 90.0)), dot(sunward, direction(uMoonAlt + 90.0, uMoonAz))) + vec2(1e-4, 0.0));
    float lit = smoothstep(-0.05, 0.15, dot(n, vec3(toSun * sin(phase), cos(phase))));
    float maria = 0.75 + 0.35 * fbm(md * 2.3 + 4.0);
    vec3 face = vec3(0.92, 0.93, 0.90) * maria;
    float alpha = moonUp * smoothstep(1.0, 0.85, r2) * (1.0 - 0.95 * overcast());
    sky = mix(sky, mix(sky + face * 0.04 * (1.0 - day), face, lit), alpha * mix(1.0, 0.75, day) * moonInWater);
  }
  sky += vec3(0.35, 0.42, 0.55) * moonUp * uMoonLit * (1.0 - day) * 0.18 * exp(-distance(p, moon) * 9.0);

  // High thin cloud in long streaks, behind the lower ones and slower.
  if (uHigh > 0.0) {
    float lift = 0.55 / (0.22 + max(uv.y - uCloudBase, 0.0));
    vec2 h = vec2((uv.x - 0.5) * uSize.x / uSize.y * (0.5 + 1.5 * lift) - 0.35 * uDrift, lift * 2.6);
    float streaks = smoothstep(mix(0.66, 0.34, uHigh), 0.9, fbm(vec2(h.x * 0.7 + 0.7 * fbm(h * 1.3 + 3.0, 3), h.y * 4.0), 5));
    vec3 thin = mix(mix(vec3(0.07, 0.085, 0.13), vec3(0.95, 0.96, 0.98), day), vec3(1.0, 0.62, 0.45), dusk * 0.7);
    sky = mix(sky, thin, (0.6 * streaks + 0.18 * uHigh) * smoothstep(0.0, 0.3, uHigh));
  }

  // Clouds, then a closed grey layer.
  vec2 q;
  vec2 found = clouds(uv, q);
  float cloud = found.x, shape = found.y;
  float thick = fbm((q + vec2(normalize(sun - p + 1e-4).x, -normalize(sun - p + 1e-4).y) * 0.13) * 1.25, 4);
  vec3 cloudColor = mix(vec3(0.07, 0.085, 0.13), vec3(0.97, 0.97, 0.99), day);
  cloudColor = mix(cloudColor, vec3(1.0, 0.60, 0.42), dusk * 0.7);
  float shade = clamp(0.62 + (shape - thick) * 3.6 - 0.5 * smoothstep(0.55, 0.85, shape), 0.0, 1.0);
  cloudColor = mix(cloudColor * vec3(0.66, 0.70, 0.77), cloudColor * 1.04, shade);
  cloudColor = mix(cloudColor, greyColor(day), overcast());
  sky = mix(sky, cloudColor, cloud * mix(0.8, 0.95, uCloud));
  float disc = sunUp * smoothstep(0.022, 0.012, ds) * (1.0 - cloud) * (1.0 - overcast()) * (1.0 - 0.7 * uFog);
  sky = mix(sky, sunColor * 2.4, disc);
  sky = mix(sky, greyColor(day) * (1.0 + (0.5 * shape - 0.25) * (1.0 - 0.7 * uSnow)), overcast() * 0.95);
  sky = mix(sky, horizonColor(day, dusk), uFog * (1.0 - 0.5 * smoothstep(0.4, 1.0, uv.y)));
  sky += lightning() * vec3(0.45, 0.50, 0.65) * (0.3 + shape);
  return mix(sky, vec3(1.5, 1.55, 1.75), bolt(p, aspect));
}

// Palms and bushes of the pictures bend with the wind: the point of the pictures that has come to t, if it is so far away.
vec2 bent(vec2 t, float away) {
  float force = min(abs(uWind) + 0.5 * abs(uBreeze.y) + 0.6 * uSquall, 70.0) / 70.0;
  vec2 cell = t * vec2(1.6, 1.0) * min(away, 400.0) * uTanHalf;
  float gust = noise(vec2(cell.x / 9.0 - uRun.y, uTime * 0.2));
  float flutter = noise(cell / 1.6 - vec2(uRun.z, 3.0)) - 0.5;
  float reach = 0.05 + 0.25 * force;   // metres
  // Between the gusts they swing back, and past where they stand.
  vec2 off = vec2(force * (sign(uWind) * (0.15 + 0.55 * gust) + 0.10 * sin(uTime * 1.9 + 7.0 * gust)) + reach * flutter * 1.6, reach * flutter - 0.35 * force * force * gust);
  off.x *= smoothstep(0.0, 0.06, t.x) * smoothstep(1.0, 0.94, t.x);   // there is no picture beyond its edges
  return t - off * uSway / (2.0 * uTanHalf) * vec2(1.0, PICTURE) / max(away, 25.0);
}

// How far away a palm or bush is; 0 where there is none.
float palm(vec2 t) {
  vec4 data = textureLod(uData, t, 0.0);
  if (data.b <= 0.004 || data.g <= 0.5 * data.b) return 0.0;
  return metres(data.r / (t.y < uShore ? 1.0 : data.b));
}

// What stands behind a thin trunk is much farther away and would hardly move, so the trunk would get gaps where it
// comes to be: a palm is looked for at every distance, the nearest first.
vec2 swayed(vec2 t) {
  for (float away = 25.0; away < 500.0; away *= 1.8) {
    float there = palm(bent(t, away));
    if (there == 0.0 || there > 2.0 * away) continue;
    vec2 from = bent(t, there);
    if (palm(from) > 0.0) return from;
  }
  float here = palm(t);
  return here > 0.0 ? bent(t, here) : t;
}

float building(vec2 t);

// In the open country the grass at one's feet and the trees behind it give way to the wind, as the palms do in swayed():
// the point of the picture that has come to t, if it is so far away. Gusts of all sizes are carried over them by the air,
// and between them the stalks spring back.
vec2 leaned(vec2 t, float away) {
  vec2 cell = vec2(t.x * 2.0 * uTanHalf * away, away * 0.25 + t.y * 6.0), wafted = vec2(uAir.x, 0.25 * uAir.y);
  float gust = 0.6 * noise((cell - 0.5 * wafted) / vec2(5.0, 4.0)) + 0.4 * noise((cell - wafted) / vec2(23.0, 40.0) + 9.0);
  float blown = push(length(uBreeze) + uSquall * gust * gust);
  // At one's feet it is grass that nods, farther on trees, which swing more slowly.
  float swing = mix(sin(uTime * 2.9 + 11.0 * gust + 0.9 * cell.x), sin(uTime * 1.3 + 8.0 * gust + 0.3 * cell.x), smoothstep(20.0, 80.0, away));
  // Metres, ever less more of them: what is farther off moves less on the screen.
  float off = blown * 0.9 * away / (away + 90.0) * (1.4 * push(uWind) * (gust - 0.15) + 0.14 * swing);
  // Even a light air stirs the stalks and the tips of the twigs: each patch as it happens to, or a regular
  // beat would run over the meadow in waves. Far off the patches are wider, or the shift would change within a
  // crown and smear it.
  // In a calm only what grows close by does: the trees farther off stand still.
  off += max(smoothstep(1.0, 6.0, length(uBreeze)), 0.6 * (1.0 - smoothstep(30.0, 70.0, away))) * min(0.025 + 0.001 * away, 0.4) * 1.8 * (noise(vec2(cell.x * 135.0 / (150.0 + away), uTime * 0.6)) - 0.5);
  return t - vec2(off * uSway * smoothstep(0.0, 0.03, t.x) * smoothstep(1.0, 0.97, t.x) / (2.0 * uTanHalf * max(away, 12.0)), 0.0);
}

// How far away a plant is; 0 where there is none, and on buildings and their fences.
float plant(vec2 t) {
  vec3 data = textureLod(uData, t, 0.0).rgb;
  if (data.b < 0.5 || data.g <= 0.5 * data.b) return 0.0;
  // Under the shore the distance is not weighted by the share of land.
  float away = metres(data.r / (t.y < uShore ? 1.0 : data.b));
  return away > 400.0 || building(t) > 0.01 ? 0.0 : away;
}

// Like swayed(), with fewer distances to look at, for these move less. A fence stays before the grass behind it.
vec2 waved(vec2 t) {
  vec3 data = textureLod(uData, t, 0.0).rgb;
  vec2 around = textureLod(uData, t, 4.0).rb;
  if (around.y < 0.004) return t;
  float own = data.b > 0.5 ? metres(data.r / data.b) : 1e6, mean = metres(around.x / around.y);
  if (own > 400.0 && mean > 600.0) return t;
  bool built = data.b > 0.5 && data.g > 0.5 * data.b && building(t) > 0.01;
  // Amid a meadow there is nothing nearer that could come before it: most of the picture needs no search.
  if (!built && own < 400.0 && abs(mean / own - 1.0) < 0.2) {
    vec2 from = leaned(t, own);
    return plant(from) > 0.0 ? from : t;
  }
  float house = built ? 0.95 * own : 1e6;
  for (float away = 14.0; away < 400.0; away *= 2.9) {
    float there = plant(leaned(t, away));
    if (there == 0.0 || there > min(2.0 * away, house)) continue;
    vec2 from = leaned(t, there);
    if (plant(from) > 0.0) return from;
  }
  return t;
}

// How much of a point belongs to a building, whose material is 1. Filtered, an edge between a house and the grass
// would have the material of a tree, so the four nearest pixels are asked one by one.
float building(vec2 t) {
  vec2 at = t * vec2(textureSize(uData, 0)) - 0.5, part = fract(at);
  ivec2 corner = ivec2(floor(at)), last = textureSize(uData, 0) - 1;
  float share = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 step_ = ivec2(i & 1, i >> 1);
    vec2 found = texelFetch(uData, clamp(corner + step_, ivec2(0), last), 0).gb;
    vec2 weight = mix(1.0 - part, part, vec2(step_));
    if (found.x > 0.8 * found.y && found.y > 0.5) share += weight.x * weight.y;
  }
  return share;
}

// The crowns of a grove far off stir as a whole, a pixel or two, each at its own time; buildings among them stand still.
vec2 stirred(vec2 t) {
  if (uGrove.z <= 0.0 || length((t - uGrove.xy) / uGrove.zw) > 1.0 || building(t) > 0.01) return t;
  vec2 crown = t * vec2(260.0, 200.0);
  float gust = noise(crown * 0.25 - vec2(0.04 * uAir.x, 0.0));     // a cell is some 25 m
  float blown = uSway * min(length(uBreeze) + uSquall * gust, 50.0) / 25.0;
  vec2 nod = vec2(noise(crown + vec2(uTime * 0.9, 0.0)), 0.5 * noise(crown + vec2(7.0, uTime * 1.1))) - vec2(0.5, 0.25);
  vec2 from = t - blown * (0.0022 * nod + vec2(0.0006 * sign(uWind) * gust, 0.0));
  // Only a tree may come here, or the water beside it would be dragged along.
  vec3 data = textureLod(uData, from, 0.0).rgb;
  return data.b > 0.5 && data.g > 0.5 * data.b && building(from) <= 0.01 ? from : t;
}

// Where the water of a stream comes from, see flow_picture() in scene/oirase.py: metres across the stream and seconds
// down to the eye. A number is spread over the bytes, which the hardware would not filter. to: how much both change over one pixel.
vec2 flowing(vec2 t, vec2 dx, vec2 dy, out vec2 to) {
  vec2 size = vec2(textureSize(uFlow, 0)), at = t * size - 0.5, part = fract(at);
  ivec2 corner = ivec2(floor(at)), last = ivec2(size) - 1;
  vec2 found[4];
  for (int i = 0; i < 4; i++) {
    ivec3 bytes = ivec3(texelFetch(uFlow, clamp(corner + ivec2(i & 1, i >> 1), ivec2(0), last), 0).rgb * 255.0 + 0.5);
    found[i] = vec2(bytes.r << 4 | bytes.g >> 4, (bytes.g & 15) << 8 | bytes.b) / vec2(200.0, 40.0);
  }
  to = abs(found[1] - found[0]) * dx.x * size.x + abs(found[2] - found[0]) * dy.y * size.y;
  return mix(mix(found[0], found[1], part.x), mix(found[2], found[3], part.x), part.y);
}

// Noise around 0, gone where its cells are too small for the pixels.
float strand(vec2 p, vec2 to) {
  return (noise(p) - 0.5) * smoothstep(1.0, 0.35, max(to.x, to.y));
}

bool level(vec2 t) {
  // The walk over the water is as level, and its side is thinner than any step.
  return textureLod(uNormal, t, 1.0).b > 0.96 || textureLod(uNormal, t + vec2(0.0, 0.012), 1.0).b > 0.96;
}

// What a pool shows upside down, unlit, and in alpha whether it is land at all. The shore above the point is looked for,
// as the distances in the picture are too coarse to tell how high the pool lies.
vec4 upended(vec2 t, vec2 ripple) {
  float shore = 0.004, last = 0.0;
  for (int i = 0; i < 14 && level(t + vec2(0.0, shore)); i++) { last = shore; shore *= 1.4; }
  for (int i = 0; i < 4; i++) {
    float mid = 0.5 * (last + shore);
    if (level(t + vec2(0.0, mid))) last = mid; else shore = mid;
  }
  vec2 at = t + vec2(0.012 * ripple.x, shore * (2.0 + 0.5 * ripple.y));
  vec3 data = textureLod(uData, at, 2.0).rgb, own = textureLod(uPaint, at, 2.0).rgb;
  vec3 woods = mix(vec3(0.10, 0.13, 0.05), vec3(0.20, 0.13, 0.05), uSeason.y);
  woods = mix(woods, vec3(0.24, 0.24, 0.25), max(uSeason.z, uGround));
  return vec4(mix(woods, own * own, smoothstep(0.75, 0.95, data.g / max(data.b, 0.01))), at.y < 1.0 ? data.b : 0.0);
}

// How strong a window looks from afar: it covers ever less of the eye, which only partly makes up for it.
// Those of a house within 60 m are seen whole.
float reach(float away) {
  return pow(min(60.0 / away, 1.0), 0.4);
}

// The light of the room behind a pane at this point, black where no one is home.
vec3 roomLight(vec2 t, float away) {
  // Of a house close by all are lit, as the squares that choose would cut its windows up.
  float on = away < 90.0 ? 1.0 : step(0.55, hash(floor(t * (uSea.x > 0.0 ? vec2(70.0, 23.0) : vec2(300.0, 190.0))))), power = 0.55;
  vec3 lamp = vec3(1.0, 0.70, 0.34);
  // A church that is lit up has all of its windows alight.
  if (all(lessThan(abs(t - uVigil.xy), uVigil.zw))) {
    on = 1.0;
    lamp = vec3(1.0, 0.62, 0.22);
    power = 1.1;
  }
  if (uRooms.z > 0.0) {
    // Each window of its own: on or off, how bright and how deep an orange.
    vec2 p = vec2(t.x * 2560.0, (1.0 - t.y) * 1600.0) - uRooms.xy;
    float row = floor((p.y + uLean.y * p.x) / uRooms.w + 0.5);
    vec2 room = vec2(floor((p.x + uLean.x * row) / uRooms.z + 0.5), row);
    float chance = hash(room + 3.0);
    on = step(row >= 9.0 ? 0.12 : 0.5, chance);      // lobby and restaurant below
    lamp = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.60, 0.16), hash(room + 41.0));
    power = 0.33 + 0.45 * hash(room + 17.0);
  }
  return lamp * power * on * reach(away);
}

// What of the lamps spills round their panes: the windows a few pixels of the picture away, the nearer the more.
// The lamp is asked for once, of the nearest: all of it in the loop takes the driver too long to compile.
vec3 windowGlow(vec2 t, float away) {
  vec2 pixel = 1.0 / vec2(textureSize(uData, 0)), pane = t;
  float sum = 0.0;
  for (int i = 0; i < 16; i++) {
    float turn = float(i) * 0.785398 + (i < 8 ? 0.0 : 0.392699), reach = i < 8 ? 2.2 : 5.0;
    vec2 at = t + reach * pixel * vec2(cos(turn), sin(turn));
    vec3 there = textureLod(uData, at, 0.0).rgb;
    // Of a building, and as bright as glass is.
    if (there.b < 0.9 || there.g < 0.8 * there.b) continue;
    float glass = smoothstep(0.55, 0.9, textureLod(uRelief, at, 0.0).g / there.b);
    if (glass > 0.0 && sum == 0.0) pane = at;
    sum += glass * (i < 8 ? 1.0 : 0.5);
  }
  // What spills round a small far pane is fainter still than the pane.
  return sum > 0.0 ? roomLight(pane, away) * reach(away) * sum / 8.0 : vec3(0.0);
}

// The lit land at a point of the pictures; coverage goes to alpha.
vec4 land(vec2 t, vec2 dx, vec2 dy, float day, float dusk) {
  if (uTropic > 0.0) t = swayed(t);
  else if (uSway > 0.0 && (uFields > 0.0 || uReeds > 0.0)) t = waved(t);
  t = stirred(t);
  vec3 data = textureGrad(uData, t, dx, dy).rgb;
  if (data.b < 0.004) return vec4(0.0);
  float cover = data.b, edge = 0.0;
  if (cover < 0.97 && t.y >= uShore && data.g > 0.7 * cover) {
    // Shares of a pixel are too coarse to tell colours from: the edge of a wall looks like the wall just inside it,
    // or a dark line is drawn round every building.
    vec2 inward = vec2(textureGrad(uData, t + dx, dx, dy).b - textureGrad(uData, t - dx, dx, dy).b,
                       textureGrad(uData, t + dy, dx, dy).b - textureGrad(uData, t - dy, dx, dy).b);
    t += 1.6 * (dx * inward.x + dy * inward.y) / max(length(inward), 0.05);
    data = textureGrad(uData, t, dx, dy).rgb;
    if (data.b < 0.004) return vec4(0.0);
    edge = smoothstep(0.7, 0.85, data.g / data.b);
  }
  // Polder land ends a hair under the horizon: its rim borders sky, not water, or it is drawn as a dark line.
  float rim = uReeds > 0.0 && uSea.x == 0.0 ? 0.004 : 0.0;
  float all = t.y < uShore - rim ? 1.0 : data.b;     // what is not sky
  float away = metres(data.r / all);
  float material = data.g / data.b;
  vec3 n = textureGrad(uNormal, t, dx, dy).rgb / all * 2.0 - 1.0;
  // The few buildings of a view, see scene/buildings.py: no tree or ground has a material this high.
  float built = material > 0.2 ? max(building(t), edge) : 0.0, flat_ = smoothstep(0.85, 0.96, length(n));
  vec3 shadows = textureGrad(uShadow, t, dx, dy).rgb / all;
  vec3 relief = textureGrad(uRelief, t, dx, dy).rgb / all;
  float open = relief.r, tone = clamp(relief.g, 0.0, 1.0);

  // The normals of trees are shorter, see materials() in scene/build.py. That gives their share of the pixel,
  // and with it what the ground beside them is.
  float grown = clamp((0.97 - length(n)) / 0.33, 0.0, 1.0) * smoothstep(0.22, 0.32, material);
  if (built > 0.0) {
    // Two walls that meet have a short normal in between, too: what is not built up tells whether a tree is there.
    float rest = clamp((material - built) / max(1.0 - built, 0.05), 0.0, 1.0);
    grown = (1.0 - built) * smoothstep(0.42, 0.58, rest);
    material = rest;
  }
  float floor_ = clamp((material - 0.6 * grown) / max(1.0 - grown, 0.05), 0.0, 0.4);
  // By the sea thin conifers stand against the sky, and would pass for leafy trees.
  float leafy = smoothstep(0.595, 0.625, material + (uSea.x > 0.0 && uTropic == 0.0 ? 0.0 : 0.35) * (1.0 - grown)) * grown;
  // At one's feet in the lowlands grow blades of grass, too thin to be told from needles, and no wood floor is there.
  float blades = uFields * (1.0 - smoothstep(90.0, 150.0, away));
  // Palm coasts have no conifers: a crown's thin edge would pass for needles and draw a dark line round it.
  leafy = max(leafy, max(blades, uTropic) * grown);
  floor_ = min(floor_, mix(0.4, 0.2, blades));
  if (grown > 0.0) {
    // Distant crowns are a few pixels wide and differ so little in the pictures that, in the soft light the needles
    // get, a wood looks smeared. So each is set off against the wood around it.
    vec2 wx = dx * 12.0, wy = dy * 12.0;
    float share = t.y < uShore ? 1.0 : max(textureGrad(uData, t, wx, wy).b, 0.3);   // no bright rim against the sky
    vec3 stand = textureGrad(uNormal, t, wx, wy).rgb / share * 2.0 - 1.0;
    vec2 around = textureGrad(uRelief, t, wx, wy).rg / share;
    float dense = grown * (1.0 - smoothstep(0.6, 0.85, length(stand)));   // not for single trees on a meadow
    n += dense * (n - stand);
    // Woods are no more open than 0.42 on average; the grass beside them would blacken their edges.
    open = clamp(open + 1.5 * dense * (open - min(around.r, 0.42)), 0.0, 1.2);
    tone = clamp(tone + 0.8 * dense * (tone - around.g), 0.0, 1.0);
  }
  n = normalize(n);

  vec3 view = normalize(ray(t));
  float height = uCameraZ + away * view.z;
  vec2 ground = vec2(t.x * 900.0, t.y * 560.0);
  float close = 1.0 - smoothstep(150.0, 1400.0, away);
  float grain = noise(ground * 1.7) * 0.5 + noise(ground * 0.3) * 0.5;
  float wide = noise(ground * vec2(0.021, 0.06) + 7.0) * 0.65 + noise(ground * vec2(0.055, 0.15)) * 0.35;

  float above = height - uLake;
  float sand = uTropic * smoothstep(0.35, 0.65, relief.b + 0.25 * (grain - 0.5)) * (1.0 - built) * (1.0 - smoothstep(0.0, 0.3, grown));
  // A crown covers only a share of the pixels at its edge, and the sand goes on under it, else every palm has a
  // grey rim. Trees write a full third channel, so their share is taken out of it first.
  float shore = clamp((relief.b - grown) / max(1.0 - grown, 0.05), 0.0, 1.0);
  float under = grown > 0.0 ? uTropic * smoothstep(0.35, 0.65, shore + 0.25 * (grain - 0.5)) * (1.0 - built) : sand;
  if (under > 0.0) {
    // The tone of sand says how high it lies, smoothed, for the waves would show the blocks of the picture's packing.
    float lie = textureLod(uRelief, t, 3.0).g;
    above = mix(above, 3.0 * (1.0 - lie) * (1.0 - lie), under);
    if (sand > 0.0) tone = mix(lie, 0.5, sand);
  }
  // Rock, from wet and dark to bleached, and yellowish here and there.
  vec3 rock = mix(vec3(0.235, 0.235, 0.24), vec3(0.525, 0.51, 0.48), tone) * mix(vec3(0.97, 0.99, 1.02), vec3(1.04, 1.0, 0.94), wide);
  // By the sea it is brown and stained, below the reach of the waves nearly black with weed.
  if (uSea.x > 0.0) rock = mix(vec3(0.135, 0.125, 0.115), vec3(0.47, 0.425, 0.365), tone) * mix(vec3(0.94, 0.97, 1.02), vec3(1.08, 1.0, 0.88), wide)
    * mix(vec3(0.40, 0.38, 0.34), vec3(1.0), smoothstep(0.4, 2.2 + 3.5 * uSea.x, above + 1.6 * (grain - 0.5) + 1.2 * (wide - 0.5)));
  if (uTropic > 0.0) {
    // Bleached above and stained by the rain; between the tides dark, but without the weed of cold seas.
    rock = uRock * mix(vec3(0.34, 0.33, 0.32), vec3(1.12), tone) * mix(vec3(0.93, 0.98, 1.03), vec3(1.06, 1.0, 0.94), wide);
    rock *= mix(vec3(0.42, 0.42, 0.40), vec3(1.0), smoothstep(0.1, 0.7 + 3.0 * uSea.x * uSea.z, above + 0.7 * (grain - 0.5) + 0.5 * (wide - 0.5)));
  }
  float spring = uSeason.x, autumn = uSeason.y, winter = uSeason.z;
  float summer = 1.0 - spring - autumn - winter;
  float patches = clamp(0.5 + 0.9 * (tone - 0.5) + 0.7 * (wide - 0.5) + 0.35 * (grain - 0.5) * (0.4 + close), 0.0, 1.0);
  // Grass up in the mountains is thin and yellower than on the pastures.
  float high = smoothstep(1200.0, 2100.0, height);
  vec3 lush = summer * vec3(0.155, 0.205, 0.075) + spring * vec3(0.165, 0.215, 0.08) + autumn * vec3(0.225, 0.195, 0.09) + winter * vec3(0.20, 0.175, 0.115);
  vec3 dry = summer * vec3(0.300, 0.340, 0.150) + spring * vec3(0.335, 0.355, 0.165) + autumn * vec3(0.43, 0.355, 0.175) + winter * vec3(0.36, 0.315, 0.215);
  vec3 meadow = mix(lush, dry, clamp(patches + 0.25 * high, 0.0, 1.0)) * mix(vec3(1.0), vec3(1.04, 0.95, 0.92), high);
  // No pasture is of one green: damp, grazed and dried parts, and all of it greyer than paint.
  meadow *= mix(vec3(0.86, 0.92, 0.97), vec3(1.14, 1.05, 0.90), noise(ground * vec2(0.006, 0.019) + 3.0));
  meadow = mix(meadow, vec3(dot(meadow, vec3(0.25, 0.65, 0.10))), 0.10);
  // Nearer than a few kilometres it is tufts and stalks, not felt.
  float tufts = 0.6 * noise(ground * vec2(0.75, 1.3) + 19.0) + 0.4 * noise(ground * vec2(0.22, 0.5) + 5.0);
  meadow *= mix(vec3(1.0), mix(vec3(0.72, 0.76, 0.78), vec3(1.27, 1.22, 1.16), tufts), 0.85 * (1.0 - smoothstep(300.0, 3000.0, away)));
  if (uTropic > 0.0) meadow *= vec3(0.62, 0.80, 0.55);   // creepers and undergrowth, no pasture
  // Close by the sward has blades, drier and lusher patches of any shape, and flowers.
  float sward = uTropic > 0.0 ? 0.0 : 1.0 - smoothstep(80.0, 700.0, away);
  float blade = 0.5;
  if (sward > 0.0) {
    // Gusts run through the grass with the wind. It stays where it grows and only bends, and what has bent shines.
    float gust = noise((ground - uAir) * vec2(0.025, 0.03));
    float blown = uSway * push(length(uBreeze) + uSquall * gust);
    float nod = blown * (1.2 * push(uWind) * gust + 0.35 * sin(uTime * 2.9 + 6.0 * noise(ground * 0.08)));
    meadow *= 1.0 + 0.30 * sward * blown * (gust - 0.5);
    vec2 q = ground + vec2(nod, 0.0);
    blade = smoothstep(0.2, 0.8, 0.5 * noise(vec2(q.x * 0.85 + q.y * 0.14, q.y * 0.15)) + 0.5 * noise(vec2(q.x * 0.6 - q.y * 0.17, q.y * 0.21) + 37.0));
    float plot = smoothstep(0.3, 0.75, noise(ground * vec2(0.03, 0.075) + 1.6 * noise(ground * 0.05) + 61.0));
    meadow *= mix(vec3(1.0), mix(vec3(0.80, 0.92, 0.84), vec3(1.24, 1.10, 0.80), plot) * mix(0.68, 1.34, blade), sward);
    float flower = smoothstep(0.76, 0.86, noise(q * vec2(0.45, 0.7) + 91.0)) * smoothstep(0.5, 0.7, noise(ground * vec2(0.022, 0.06) + 5.0));
    vec3 bloom = mix(vec3(0.85, 0.66, 0.06), vec3(0.80, 0.80, 0.74), smoothstep(0.4, 0.6, noise(ground * 0.04 + 23.0)));
    meadow = mix(meadow, bloom, flower * sward * (spring + 0.45 * summer));
  }
  // A wet lowland far off is one greyish green: its dry plots and flowers would glare there as yellow strips.
  if (uReeds > 0.0 && uSea.x == 0.0) meadow = mix(meadow, lush * 0.75, 0.85 * smoothstep(60.0, 220.0, away));
  vec3 albedo = mix(rock, meadow, smoothstep(0.02, 0.19, floor_ + 0.09 * (blade - 0.5) * sward));
  albedo = mix(albedo, vec3(0.13, 0.14, 0.08) * (0.7 + 0.6 * tone), smoothstep(0.22, 0.39, floor_));
  if (under > 0.0) {
    // Trodden and blown about where it is dry, firm and dark where the last waves have been.
    float wet = smoothstep(0.55 + 1.2 * uSea.x * uSea.z, 0.12, above + 0.25 * (wide - 0.5));
    vec3 dryer = uSand * (0.80 + 0.16 * wide + 0.16 * close * (grain - 0.5));
    albedo = mix(albedo, dryer * mix(vec3(1.0), vec3(0.62, 0.60, 0.56), max(wet, 0.8 * uRain)), under);
    float close_ = under * (1.0 - smoothstep(14.0, 34.0, away));
    if (close_ > 0.0) {
      // Where on the beach: metres to the right of the camera and ahead of it, and across and along the shore.
      vec2 at = view.xy * (uCameraZ - uLake - above) / max(-view.z, 0.05);
      vec2 place = vec2(dot(at, vec2(0.97, 0.24)), dot(at, vec2(-0.24, 0.97)));
      // Ripples that the water and the wind have left, clearer in some places than in others, and hollows of feet.
      float phase = 14.0 * place.x + 5.0 * noise(place * vec2(0.9, 0.35)) + 1.8 * noise(at * 2.3);
      float ripple = close_ * smoothstep(0.25, 0.65, noise(at * 0.22 + 7.0));
      vec2 hollow = vec2(noise(at * 2.4 + vec2(0.18, 0.0)) - noise(at * 2.4 - vec2(0.18, 0.0)), noise(at * 2.4 + vec2(0.0, 0.18)) - noise(at * 2.4 - vec2(0.0, 0.18)));
      vec2 slope = vec2(0.97, 0.24) * 0.55 * ripple * cos(phase) + hollow * 0.55 * close_ * (1.0 - wet);
      vec3 ahead = direction(0.0, uHeading);
      n = normalize(n + vec3(ahead.y, -ahead.x, 0.0) * slope.x + ahead * slope.y);
      albedo *= 1.0 - 0.17 * ripple * smoothstep(0.2, -0.9, sin(phase));
      // The tide line: a broken band of weed and rubbish where the last high water reached.
      float line = 0.62 + 1.2 * uSea.x * uSea.z + 0.16 * (noise(vec2(place.y * 0.23, 3.0)) - 0.5);
      float band = smoothstep(0.11, 0.025, abs(above - line));
      // Shreds, not puddles: mostly the finest grain, for coarser noise gathers into dark blotches on the pale sand.
      float shreds = 0.15 * noise(at * 3.5) + 0.35 * noise(at * 11.0) + 0.50 * noise(place * vec2(34.0, 19.0));
      float clumps = smoothstep(0.56, 0.70, shreds) * smoothstep(0.08, 0.45, noise(vec2(place.y * 0.5, 11.0)));
      albedo = mix(albedo, vec3(0.17, 0.135, 0.07) * (0.6 + 0.8 * noise(at * 23.0)), 0.6 * close_ * band * clumps);
      albedo = mix(albedo, vec3(0.28, 0.22, 0.14), 0.5 * close_ * smoothstep(0.18, 0.0, abs(above - line)) * smoothstep(0.55, 0.75, noise(at * 7.0 + 31.0)));
    }
  }
  if (uFields > 0.0) {
    // The tone says what grows on a field: ploughed earth, young crops, grass or ripe grain.
    vec3 earth = vec3(0.21, 0.155, 0.105);
    vec3 ripe = summer * vec3(0.50, 0.41, 0.17) + spring * vec3(0.55, 0.52, 0.09) + autumn * vec3(0.34, 0.25, 0.13) + winter * vec3(0.29, 0.24, 0.16);
    vec3 crop = mix(earth, lush, smoothstep(0.23, 0.27, tone));
    crop = mix(crop, dry, smoothstep(0.50, 0.54, tone));
    crop = mix(crop, ripe, smoothstep(0.73, 0.77, tone));
    // The slope at one's feet is pasture, whatever grows down in the valley.
    crop = mix(meadow, crop * (0.92 + 0.16 * grain), smoothstep(500.0, 1500.0, away));
    albedo = mix(albedo, crop, uFields * smoothstep(0.1, 0.19, floor_) * (1.0 - smoothstep(0.22, 0.39, floor_)));
  }

  // Snow above the snow line of the season, and everywhere when it lies at the reported place. It comes to
  // the hollows and ledges first; steep faces never keep it.
  float snow = 0.0, load = 0.0;
  vec3 crust = vec3(0.0);
  float line = mix(uSnowLine, 0.0, uGround);
  if (height > line - 900.0 && uTropic == 0.0) {
    // Lower down on the shaded north sides than on the sunny ones.
    // Not by the small bumps of great walls: they would move the line about and stipple the slopes with snow.
    load = smoothstep(line - 450.0, line + 450.0, height + (wide - 0.5) * 300.0 + n.y * mix(200.0, 30.0, uCrags));
    float need = mix(1.25, 0.36, sqrt(load));
    // Much of it lies on the grass long before it holds on rock.
    float holds = relief.b + 0.16 * (tone - 0.5) + 0.14 * (grain - 0.5) + (0.05 + 0.20 * load) * smoothstep(0.03, 0.15, floor_);
    // Around the closed cover, flecks on ledges and in cracks: rock does not go from bare to white at a line.
    snow = max(smoothstep(need - 0.08, need + 0.08, holds), 0.55 * load * smoothstep(need - 0.36, need, holds + 0.5 * (grain - 0.5)));
    // The pictures carry small bumps of rock, which snow evens out.
    if (snow > 0.0) {
      float wider = 5.0 + 32.0 * close;
      vec3 even = textureGrad(uNormal, t, dx * wider, dy * wider).rgb * 2.0 - 1.0;
      even.z += 1.5 * (1.0 - length(even));   // where they cancel out, what is left points anywhere
      float buried = snow * smoothstep(0.6, 1.0, data.b) * (1.0 - grown) * (1.0 - built);
      n = normalize(mix(n, normalize(even), mix(0.6, 0.93, close) * buried));
      shadows = mix(shadows, textureGrad(uShadow, t, dx * 6.0, dy * 6.0).rgb, 0.65 * buried * close);
    }
    if (snow * close > 0.0) {
      // The wind packs low ridges into it, and close by its grain shows.
      vec2 q = ground * vec2(0.05, 0.22) + 1.5 * noise(ground * 0.03);
      crust = snowGrain(ground * vec2(0.022, 0.05)) * close * snow;
      n = normalize(n + vec3(0.25, -0.5, 0.0) * (noise(q + vec2(0.0, 0.35)) - noise(q - vec2(0.0, 0.35))) * close * snow * 0.2 + vec3(-crust.xy * 0.35, 0.0));
    }
  }
  // Salt water keeps it off the rocks.
  if (uSea.x > 0.0) snow *= smoothstep(1.0, 4.5, above + 2.0 * (wide - 0.5));
  if (uFalls > 0.0 && snow > 0.0) {
    // Ledges of rock stand out of the snow on the walls of the gorge, or they are one smooth white sheet.
    float bed = noise(ground * vec2(0.035, 0.19) + vec2(0.0, 2.5 * noise(ground * 0.022)));
    float crag = smoothstep(0.45, 0.68, 0.65 * bed + 0.35 * noise(ground * vec2(0.16, 0.34) + 31.0));
    snow *= 1.0 - 0.9 * crag * (1.0 - grown) * (1.0 - built) * (1.0 - smoothstep(0.6, 0.9, n.z));
  }
  float window = 0.0;
  float wet = 0.0, still = 0.0;   // falling and standing water
  vec2 swell = vec2(0.0);
  float ridge = 0.0, deep = 1.0, film = 0.0;   // of a stream: the slope of its standing waves, metres into the water from a rock, wet rock
  if (built > 0.0) {
    // Their colours come from a picture of their own, as square roots. Snow lies on what is flat enough only.
    vec3 own = min(textureGrad(uPaint, t, dx, dy).rgb / all, 1.0);
    // At an edge the tone is partly that of the grass or the depth of the water, which must not light up.
    window = smoothstep(0.75, 1.0, built) * smoothstep(0.55, 0.9, tone) * smoothstep(0.90, 0.99, data.b);
    albedo = mix(albedo, own * own, built);
    snow = mix(snow, smoothstep(0.2, 0.6, load) * smoothstep(0.45, 0.65, n.z), built);
    if (uSea.x > 0.0) snow *= smoothstep(1.0, 4.5, above + 2.0 * (wide - 0.5));   // nor does it lie on the ledges the spray reaches
    if (uStream > 0.0) {
      vec3 wash = textureGrad(uWash, t, dx, dy).rgb;
      float shore = (wash.r - 0.5) * (wash.r > 0.5 ? 1.0 : 2.0), beat = 0.2 * wash.g;
      // The tone of the picture is how white the water is, and 0.3 on the rocks. Where it climbs a rock it is as white as around it.
      vec3 around = textureLod(uRelief, t, 3.0).rgb;
      float white = clamp((tone - 0.3 * (1.0 - relief.b)) / max(0.5 * relief.b, 0.1), 0.0, 1.0);
      white = mix(clamp((around.g - 0.3 * (1.0 - around.b)) / max(0.5 * around.b, 0.1), 0.0, 1.0), white, smoothstep(0.5, 1.0, relief.b));
      // What floats keeps its line, and gets to the eye as much later as it is farther up: so all goes with the water,
      // slowly in the pools and fast down the steps, and is drawn out there.
      vec2 to, at = flowing(t, dx, dy, to);
      // The water rises and falls along each rock, here and there in its own time, and what it has left is wet for a while.
      float rise = 0.0, slap = 0.5, meets = 0.0;
      if (shore > -0.8 && shore < 0.45) {
        // Not where a rock only hides the water far behind it: there the picture jumps from one to the other, to the sides or upwards.
        float jump = max(abs(textureGrad(uWash, t + 1.5 * dx, dx, dy).r - textureGrad(uWash, t - 1.5 * dx, dx, dy).r), wash.r - textureGrad(uWash, t + 1.5 * dy, dx, dy).r);
        meets = smoothstep(0.26, 0.12, jump);
        slap = 0.62 * noise(vec2(at.x * 2.1, at.y * 1.2 + uTime * 1.15)) + 0.38 * noise(vec2(at.x * 5.3 + uTime * 0.6, at.y * 2.6 + uTime * 2.7) + 23.0);
        slap = mix(0.5, slap, smoothstep(-0.8, -0.5, shore));
        rise = beat * (4.4 * slap - 1.7);
      }
      deep = rise - shore;
      float pixel = 3.0 * dy.y * away * uTanHalf / PICTURE;
      wet = built * mix(smoothstep(0.04, 0.96, relief.b), smoothstep(-pixel, pixel, deep), meets);
      film = built * meets * (1.0 - wet) * smoothstep(0.05 + 0.4 * beat, 0.0, shore - 1.2 * beat);
      snow *= (1.0 - film) * (1.0 - wet);
      // On a rock under water there is the light of the water.
      float plunge = smoothstep(0.90, 0.65, n.z) * smoothstep(0.6, 1.0, relief.b);     // the face of a step, that the water falls down
      n = normalize(mix(n, vec3(0.0, 0.0, 1.0), wet * (1.0 - relief.b)));
      open = mix(open, max(open, around.r), wet);
      // And where the water leaves its place, the rock goes on down. The water throws some light on the foot of a rock.
      float laid = film * relief.b;
      n = normalize(mix(n, vec3(0.0, -0.85, 0.5), laid));
      open = mix(open, 0.3, laid);
      open += 0.30 * (1.0 - laid) * meets * (1.0 - wet) * smoothstep(0.45, 0.0, shore) * (1.0 - open);
      at.y += uTime;
      float patchy = strand(at * vec2(0.9, 0.55), to);
      vec2 bent = at + vec2(0.18 * patchy, 0.0);
      float threads = 0.0, most = 0.42;
      for (vec2 fine = vec2(4.3, 0.9); most > 0.10; fine *= vec2(2.2, 1.9), most *= 0.80) {
        // Along the way no finer than 9 waves a second, or they pass faster than the picture is drawn, and flicker.
        vec2 grain = vec2(fine.x, min(fine.y, 9.0));
        threads += most * strand(bent * grain + fine.yx, to * grain);
      }
      swell = 0.5 * (vec2(patchy, strand(at * vec2(1.7, 1.1) + 57.0, to * 1.7)) + vec2(threads, strand(at * vec2(9.0, 5.0) + 31.0, to * 9.0)));
      // The bed shows through, and barely stirs with the waves; not next to a rock, which would stir along.
      vec2 bend = swell * vec2(0.0022, 0.0030) * smoothstep(0.9, 1.0, around.b);
      vec3 bed = textureGrad(uPaint, t + bend, dx, dy).rgb;
      albedo = mix(mix(albedo, vec3(0.085, 0.078, 0.064), laid) * (1.0 - 0.5 * film), 1.4 * bed * bed * mix(0.45, 1.0, relief.b), wet);
      // The waves gather the light into a net of bright lines on the bed.
      float net = 1.0 - abs(2.0 * strand(at * vec2(3.3, 2.4) + 2.0 * swell + 13.0, to * 3.3)) - abs(2.0 * strand(at * vec2(4.9, 1.7) - 2.0 * swell + 71.0, to * 4.9));
      albedo *= 1.0 + wet * (0.9 * smoothstep(0.55, 0.95, net) - 0.15);
      // Foam is a veil of threads and froth, dense at the foot of a drop and soon torn; between them the water stays clear.
      float froth = strand(at * vec2(5.0, 5.0) + 90.0, to * 5.0) + 0.7 * strand(at * vec2(12.0, 7.5) + 17.0, to * 12.0) + 0.5 * strand(at * vec2(29.0, 9.0), to * 29.0);
      // At the foot it boils: lumps that swell up and burst where they are, one through the other, with no grain along the stream.
      // Their place is that on a level 2.9 m under the eye, as the distances in the picture come in steps.
      float churn = smoothstep(0.30, 0.65, white * (1.0 + 0.8 * patchy)) * (1.0 - plunge), lumps = 0.5, hollow = 0.0;
      if (churn > 0.0) {
        vec2 spot = 2.9 / max(-ray(t).z, 0.03) * vec2(ray(t).x, 1.0) + 0.12 * vec2(froth, threads);
        lumps = 0.55 * noise(vec2(spot.x * 4.1, spot.y * 2.6 + uTime * 1.7)) + 0.45 * noise(vec2(spot.x * 8.7 + 31.0, spot.y * 5.2 - uTime * 2.3));
        // The side of a lump that is turned to the eye gets less of the sky.
        hollow = noise(vec2(spot.x * 8.7 + 31.0, spot.y * 5.2 + 0.5 - uTime * 2.3)) - noise(vec2(spot.x * 8.7 + 31.0, spot.y * 5.2 - 0.3 - uTime * 2.3));
      }
      // A falling sheet is clear at the lip and tears into ropes on the way down.
      float ropes = plunge * smoothstep(0.02, 0.35, white + 0.10) * max(0.30 + 3.4 * threads + 0.8 * patchy, 0.0);
      float veil = ropes + 1.1 * churn * smoothstep(0.34, 0.70, lumps + 0.35 * froth)
        + (1.0 - plunge) * (1.0 - 0.5 * churn) * max(white * (1.0 + 1.3 * patchy) - 0.06, 0.0) * max(0.80 + 2.0 * threads * (1.0 - churn) + 1.3 * froth, 0.0) + 0.22 * max(threads + 0.5 * froth - 0.16, 0.0);
      // The slap of the water leaves froth along a rock, which the next one takes along.
      float collar = meets * smoothstep(0.08 + 3.0 * beat, 0.0, deep) * smoothstep(0.32, 0.62, slap + 0.25 * patchy);
      veil += collar * (0.9 + 9.0 * beat) * max(0.45 + 2.4 * froth + 2.0 * threads, 0.0);
      float foam = 1.0 - exp(-2.0 * max(veil, 0.0));
      // Rings run out from there.
      swell += vec2(0.4, 1.0) * 6.0 * beat * sin(26.0 * deep - 5.0 * uTime + 9.0 * slap) * exp(-3.5 * max(deep, 0.0)) * smoothstep(1.0, 0.8, abs(deep));
      // The standing waves keep their place, but quiver in the current. Not sharp, or their mirror images look like oil.
      ridge = (2.0 * textureLod(uWash, t + swell * vec2(0.008, 0.012), 3.0).b - 1.0) * (0.75 + 0.9 * patchy + 0.7 * slap);
      ridge /= 1.0 + 4.0 * abs(ridge);     // or the steep ones would mirror the whole wood in a few pixels
      if (meets < 0.5) deep = max(deep, 0.35);
      albedo = mix(albedo, mix(vec3(0.36, 0.44, 0.40), vec3(0.66, 0.71, 0.70), smoothstep(0.20, 0.95, foam + 0.25 * froth)) * mix(1.0, clamp(0.62 - 0.75 * hollow + 0.35 * froth, 0.30, 1.05), churn), foam * wet);
      still = wet * (1.0 - foam);
    } else if (uFalls > 0.0) {
      wet = built * smoothstep(0.10, 0.50, relief.b);
      still = built * smoothstep(0.76, 0.92, relief.b);
      float frost = smoothstep(0.2, 0.7, load) * max(winter, uGround);
      // Snow holds on every lobe of the tufa, but on no water, nor on the edge of any, which would draw a line.
      snow = max(snow, built * smoothstep(0.2, 0.7, load) * smoothstep(0.30, 0.62, n.z + 0.3 * (grain - 0.5))) * (1.0 - built * smoothstep(0.02, 0.25, relief.b));
      // Its tone says where icicles hang.
      vec3 ice = vec3(0.60, 0.70, 0.76);
      albedo = mix(albedo, ice, 0.9 * built * frost * (1.0 - wet) * smoothstep(0.32, 0.46, tone) * (1.0 - smoothstep(0.52, 0.60, tone)));
      // The strands of the falls and the foam at their feet are painted. Streaks run down them, two sizes at two speeds.
      float white = smoothstep(0.22, 0.62, albedo.g);
      float streak = 0.55 * noise(vec2(t.x * 700.0, t.y * 70.0 + uTime * 4.0)) + 0.45 * noise(vec2(t.x * 1500.0, t.y * 200.0 + uTime * 9.0));
      vec3 falling = albedo * (1.0 + 0.6 * (streak - 0.5) * smoothstep(0.10, 0.45, albedo.g));
      // The feet of the falls: a pool lies below and a fall comes down above.
      vec2 up = vec2(0.0, 0.022);
      float over = textureLod(uRelief, t + up, 4.5).b;
      float foot = smoothstep(0.08, 0.40, textureLod(uRelief, t - up, 4.5).b - over) * smoothstep(0.20, 0.50, over);
      // In the frost less comes down, the rock shows between the strands, and along them it freezes.
      falling = mix(falling, mix(vec3(0.075, 0.080, 0.080), falling * vec3(0.96, 1.02, 1.07), smoothstep(0.15, 0.85, white)), 0.75 * frost * (1.0 - foot));
      falling = mix(falling, ice, 1.6 * white * (1.0 - white) * frost * (1.0 - foot));
      // Where a fall comes down the foam heaves, and drifts off.
      float churn = noise(vec2(t.x * 420.0, t.y * 900.0 + uTime * 1.6)) * 0.6 + noise(vec2(t.x * 1100.0 - uTime * 0.5, t.y * 2100.0 + uTime * 2.5)) * 0.4;
      vec3 pool = albedo * mix(vec3(1.0), vec3(0.62, 0.70, 0.70), winter * (1.0 - white)) * (1.0 + 0.7 * (churn - 0.5) * white);
      // Away from the fall the foam tears into lace, or it lies on the pool as a flat patch.
      float lace = smoothstep(0.32, 0.68, noise(vec2(t.x * 230.0 + 2.0 * churn, t.y * 750.0 - uTime * 0.5)));
      pool *= 1.0 - 0.45 * (1.0 - lace) * smoothstep(0.30, 0.65, albedo.g);
      albedo = mix(albedo, falling, wet * (1.0 - still));
      albedo = mix(albedo, pool, still);
      // Mist drifts about there, the more the higher the fall is.
      vec3 poured = textureLod(uPaint, t + 2.0 * up, 5.0).rgb;
      float puffs = noise(vec2(t.x * 34.0 - uAir.x * 0.036, t.y * 60.0 - uTime * 0.16)) * 0.6 + noise(vec2(t.x * 90.0 - uTime * 0.2, t.y * 130.0 - uTime * 0.4)) * 0.4;
      float mist = 0.75 * built * foot * smoothstep(0.38, 0.62, min(poured.r, poured.g)) * smoothstep(0.15, 0.75, puffs);
      albedo = mix(albedo, vec3(0.62, 0.66, 0.67), mist);
      // Light goes through drops, so they shade each other less than rock does.
      open = max(open, 0.85 * max(wet * (1.0 - still), mist));
      still *= 1.0 - mist;
    }
  }
  albedo = mix(albedo, snowWhite() * (0.93 + 0.10 * tone + 0.10 * crust.z), snow);
  load *= max(winter, uGround);

  if (grown > 0.0) {
    // Every tree has its own green, and so has every stand. Leaves: fresh in spring, in mixed colours in autumn,
    // bare twigs in winter.
    vec3 needles = mix(vec3(0.125, 0.155, 0.09), vec3(0.25, 0.28, 0.135), clamp(0.55 * tone + 0.9 * wide - 0.25, 0.0, 1.0));
    float turned = clamp(0.5 + 1.3 * (tone - 0.5) + 0.8 * (wide - 0.5), 0.0, 1.0);
    vec3 leaves = summer * mix(vec3(0.125, 0.165, 0.065), vec3(0.235, 0.275, 0.11), tone) + spring * mix(vec3(0.18, 0.24, 0.08), vec3(0.31, 0.37, 0.14), tone)
      + winter * mix(vec3(0.20, 0.175, 0.145), vec3(0.29, 0.26, 0.215), tone) + autumn * mix(vec3(0.42, 0.33, 0.12), vec3(0.36, 0.185, 0.075), turned);
    if (uTropic > 0.0) leaves = mix(vec3(0.105, 0.165, 0.045), vec3(0.285, 0.365, 0.105), clamp(tone + 0.5 * (wide - 0.5), 0.0, 1.0));
    float lawn = uSea.x > 0.0 ? leafy : 0.0;
    // Reed dries to straw, which stands until the new blades come through it.
    if (uReeds > 0.0) {
      float reed = (1.0 - smoothstep(0.7, 1.0, (height - uLake) / uReeds)) * (uSea.x > 0.0 ? lawn : 1.0);
      leaves = mix(leaves, mix(vec3(0.29, 0.235, 0.135), vec3(0.47, 0.39, 0.235), tone), reed * (winter + 0.75 * autumn + 0.35 * spring));
      leafy = max(leafy, reed);
    }
    // What stood in summer is straw by winter, down to the last green at the roots.
    leaves = mix(leaves, mix(lush, dry, clamp(0.2 + tone, 0.0, 1.0)) * 1.1, blades);
    vec3 tree = mix(needles, leaves, leafy) * (0.86 + 0.28 * grain);
    // Snow lies on the upper branches, more on some trees than on others.
    float laden = load * smoothstep(0.22, 1.05, open * 0.7 + 0.35 * n.z + 0.5 * (tone - 0.5) + 0.4 * (grain - 0.5)) * (1.0 - (uFalls > 0.0 ? 0.15 : 0.55) * leafy);
    laden = max(laden, 0.95 * lawn * load * smoothstep(0.3, 0.7, grain + 0.35));
    tree = mix(tree, snowWhite() * 1.12, 0.8 * laden);
    // A bare crown is twigs, and what lies behind shows through: else the woods of the gorge are rows of brown balls.
    float twigs = 0.6 * noise(ground * vec2(1.1, 0.28) + 43.0) + 0.4 * noise(ground * vec2(0.45, 0.6) + 11.0);
    float gaps = uFalls > 0.0 ? winter * leafy * (0.25 + 0.65 * smoothstep(0.40, 0.62, twigs)) : 0.0;
    vec3 behind = mix(vec3(0.30, 0.275, 0.24), snowWhite() * 0.8, 0.85 * load);
    albedo = mix(albedo, mix(tree, behind, gaps), grown);
    snow = mix(snow, laden * (1.0 - gaps), grown);
    open = mix(open, max(open, 0.8), gaps * grown);
  }

  albedo *= 1.0 - 0.2 * uRain;   // wet ground is darker

  if (sand > 0.5 && above < 2.0) {
    // Each wave runs up the beach as a thin sheet, drains off more slowly than it came, and leaves a line of foam where it turns back.
    // The place comes from the eye's height: the distance in the picture goes by steps, which would show here.
    vec2 at = view.xy * min((uCameraZ - uLake - 0.3) / max(-view.z, 0.0001), 1.5 * away);
    float beat = uTime / 7.0 + 1.3 * noise(at / 14.0), high = 0.10 + 0.6 * uSea.x * uSea.z;
    float reach = high * (0.35 + 0.65 * noise(vec2(floor(beat) * 3.7, at.y / 25.0))) * sin(3.1416 * pow(fract(beat), 0.65)) + 0.05 * noise(at / 1.5) + 0.04 * noise(at * 2.5);
    float sheet = smoothstep(0.05, -0.04, above - reach);
    float edge = smoothstep(0.16, 0.0, abs(above - reach + 0.03) / high) * smoothstep(1.0, 0.5, fract(beat));
    albedo = mix(albedo, uSand * vec3(0.60, 0.72, 0.74), 0.65 * sheet);
    // Down at the water it is the bottom seen through it, as on the other side of the line.
    albedo = mix(albedo, uSand * vec3(0.66, 0.74, 0.70), smoothstep(0.05 + 0.12 * noise(at / 1.8), 0.0, above));
    albedo = mix(albedo, vec3(0.74, 0.76, 0.76), lace(at, 0.72 * max(edge, 0.4 * sheet), length(vec2(dx.x, dy.y)) * away * uTanHalf));
  } else if (uSea.x > 0.0 && sand < 0.5 && above < 4.0 && (uTropic == 0.0 ? 0.0 : built) + grown < 0.5) {
    // On a cold coast the ledges that the waves break on are built, too.
    // Waves run up the rocks, one after another, and drain off them. A storm throws the cold surf high over the ledges.
    vec2 at = view.xy * away;
    float heavy = uTropic > 0.0 ? 0.0 : smoothstep(0.3, 0.7, uSea.x * uSea.z);
    float run = (1.1 + 2.6 * uSea.x * uSea.z + 4.5 * heavy) * noise(vec2(dot(at, vec2(0.13, 0.05)) + 5.0, uTime / 3.4)) * (0.3 + 1.2 * noise(at * 0.35));
    // It must fade out below the height where this stops, or it ends in a straight edge.
    if (uTropic == 0.0) run = min(run, 3.7);
    float wash = lace(at + vec2(0.0, 2.0 * above), mix(0.80, 1.0, heavy) * smoothstep(run + 0.3, run - 0.5, above), length(vec2(dx.x, dy.y)) * away * uTanHalf);
    albedo = mix(albedo, vec3(0.70, 0.72, 0.73), wash * (1.0 - floor_ * 2.5) * (uTropic > 0.0 ? 1.0 : mix(0.6, 1.0, heavy)));
  }

  float baked = sunlight(shadows);
  // Clouds throw their shadows, which drift over the land with the wind.
  if (uCloud > 0.05 && uCloud < 0.95) {
    vec2 under = view.xy * away / 2400.0 - uGusts * 0.001;
    float thickness = 0.65 * noise(under) + 0.35 * noise(under * 2.7 + 11.0);
    baked *= 1.0 - 0.6 * smoothstep(0.66 - 0.35 * uCloud, 0.86 - 0.35 * uCloud, thickness);
  }
  // Under a canopy the light comes through the leaves, more than the baked shade of solid ones lets in.
  if (uStream > 0.0) open += 0.55 * (1.0 - wet) * (1.0 - 0.5 * open);
  float facing = sunFacing(n, max(snow, 0.8 * grown));   // light spreads among the needles, too
  vec3 lit = albedo * illumination(n, facing * baked, mix(0.18, 0.45, grown) + mix(0.92, 0.75, grown) * open, snow, day, dusk);
  // The sunny ground lights up the shaded walls, or they would be too dark for what they are.
  lit += albedo * built * sunColor() * 0.20 * open * (1.0 - abs(n.z)) * smoothstep(-2.0, 25.0, uSunAlt) * (1.0 - 0.9 * overcast());
  // Single crystals flash in the sun, close by only.
  float glint = snow * (1.0 - grown) * (1.0 - smoothstep(60.0, 500.0, away));
  if (glint > 0.0) lit += sunColor() * glint * facing * baked * smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast())
    * 0.35 * smoothstep(0.994, 1.0, hash(floor(t / (vec2(dx.x, dy.y) * 1.5))));

  if (film > 0.0) {
    // The wet foot of a rock shines, and water trickles down it.
    vec3 way = normalize(view), back = reflect(way, n);
    float run = smoothstep(0.45, 0.8, noise(vec2(t.x * 420.0, t.y * 130.0 + uTime * 1.6)));
    lit += film * (1.0 - relief.b) * (1.0 - snow) * open * (0.02 + 0.05 * run + 0.5 * pow(1.0 - clamp(-dot(way, n), 0.0, 1.0), 4.0)) * smoothstep(0.0, 0.7, back.z) * horizonColor(day, dusk);
  }

  // The pools mirror the sky, the more the flatter they are looked across.
  if (still > 0.0) {
    vec2 ripple = uStream > 0.0 ? swell : vec2(noise(vec2(t.x * 240.0, t.y * 900.0 + uTime * 0.7)), noise(vec2(t.x * 610.0 + uTime * 0.9, t.y * 1900.0))) - 0.5;
    vec3 way = normalize(view), up_ = normalize(vec3((0.05 + 0.002 * abs(uWind)) * ripple - vec2(0.0, ridge), 1.0)), back = reflect(way, up_);
    vec3 above_ = mix(vec3(0.05, 0.09, 0.07), vec3(0.55, 0.72, 0.95), smoothstep(0.08, 0.45, back.z));
    if (uStream > 0.0) {
      // Over a stream the leaves close: lit and shaded sprays of them, dark trunks, and specks of the sky.
      vec2 up = vec2(back.x, back.z) / (0.6 + 0.4 * max(back.y, 0.0)) + 0.24 * ripple;
      vec3 leaves = summer * vec3(0.26, 0.36, 0.10) + spring * vec3(0.32, 0.44, 0.13) + autumn * vec3(0.58, 0.34, 0.09) + winter * vec3(0.42, 0.43, 0.44);
      float spray = 0.6 * noise(up * vec2(17.0, 9.0) + 3.0) + 0.4 * noise(up * vec2(37.0, 20.0));
      above_ = leaves * mix(0.18, 1.25, smoothstep(0.30, 0.70, spray)) * mix(0.35, 1.0, smoothstep(0.24, 0.36, noise(vec2(up.x * 13.0, 0.7 * up.y))));
      // Next to a rock the water mirrors its dark side.
      above_ *= mix(0.15, 1.0, smoothstep(0.0, 0.7, deep + 0.25 * ripple.y));
      // Far off many of the specks fall in a pixel: they would draw thin lines along the waves, so only their mean is left.
      above_ = mix(above_, vec3(0.75, 0.88, 0.95), mix(0.7, 0.25, smoothstep(9.0, 20.0, away)) * smoothstep(mix(0.50, 0.30, smoothstep(9.0, 20.0, away)), 0.80, 0.55 * noise(up * vec2(21.0, 14.0) + 40.0) + 0.45 * noise(up * vec2(45.0, 30.0) + 8.0)));
    }
    if (uStream == 0.0) {
      vec4 land = upended(t, ripple);
      above_ = mix(above_, 0.75 * land.rgb, land.a);
    }
    vec3 mirrored = above_ * horizonColor(day, dusk);
    lit = mix(lit, mirrored, (0.04 + 0.96 * pow(1.0 - clamp(uStream > 0.0 ? -dot(way, up_) : -way.z, 0.0, 1.0), 4.0 + uStream)) * still * (1.0 - snow));
  }

  // Some rooms have their light on at night.
  if (window > 0.0) {
    // By day the panes mirror the sky, each a little differently hung, or what stands before the house.
    vec2 pane = t * vec2(170.0, 110.0);      // smoothly, as a grid would cut across the windows
    vec3 way = normalize(view), back = reflect(way, normalize(n + 0.06 * (vec3(noise(pane), noise(pane + 7.0), noise(pane + 13.0)) - 0.5)));
    vec3 mirrored = mix(vec3(0.10, 0.11, 0.09), mix(vec3(1.0), vec3(0.55, 0.72, 0.95), smoothstep(0.0, 0.7, back.z)), smoothstep(-0.05, 0.10, back.z + 0.05 * noise(pane + 3.0))) * horizonColor(day, dusk);
    lit += mirrored * window * flat_ * (0.10 + 0.90 * pow(1.0 - clamp(-dot(way, n), 0.0, 1.0), 5.0)) * (0.4 + 0.6 * open);
    lit += roomLight(t, away) * window * (1.0 - day);
  }

  if (built > 0.0 && day < 1.0) lit += 1.3 * windowGlow(t, away) * (1.0 - window) * (1.0 - day);

  // Under the cloud the sky behind is that very cloud: no colour of its own could match it everywhere.
  if (uCameraZ <= uDeck.x) cover *= 1.0 - inCloud(t, away, height);

  return vec4(veil(lit, t, away, height, day, dusk), cover);
}

// How much land a ray mirrored in the water, away metres off and seen down the given slope, has run into at a point:
// the coverage there, 0 to 1. The look is a few texels across: one drawn out down the picture keeps the tips of trees
// sharper, but costs a lake half as much again. The distance is taken coarser: where it leaps from near trees to the
// shore behind them, the mirrored height would leap with it and cut the reflection into hard-edged teeth.
float meets(vec2 at, float away, float slope, float down) {
  // On the sea, seen from high above, the steps are so long that a narrow strip of a far wall is mirrored as a row of
  // squares. There the look grows with the step.
  float lod = uSea.x > 0.0 ? max(2.5, log2(0.5 * down * float(textureSize(uData, 0).y))) : 2.5;
  float covered = textureLod(uData, at, lod).b;
  if (covered < 0.02) return 0.0;
  vec3 around = textureLod(uData, at, lod + 1.0).rgb;
  float there = metres(around.r / (at.y < uShore ? 1.0 : max(around.b, 0.02)));
  vec3 up = ray(at);
  float soft = down * uTanHalf / PICTURE;
  return there > away ? covered * smoothstep(-soft, soft, up.z / length(up.xy) - slope * (there - 2.0 * away) / there) : 0.0;
}

// The lake at a point of the pictures: a mirror that the wind ruffles, over water with a colour of its own; ice in winter.
// How much of a light in the sky the waves throw back along the ray r. source is its place on the screen.
float glints(vec2 source, float altitude, vec3 r, vec2 scale, float tilt, float waves) {
  vec2 towards = normalize(ray(vec2(0.5 + (source.x - 0.5) * scale.x, uHorizon)).xy);
  float a = radians(altitude);
  vec3 halfway = normalize(vec3(towards * cos(a), sin(a)) - normalize(r));
  vec2 needed = halfway.xy / halfway.z;
  float spread = 0.02 + 1.6 * tilt;
  float share = exp(-dot(needed, needed) / (2.0 * spread * spread));
  if (share <= 0.002) return 0.0;
  vec2 grid = gl_FragCoord.xy / max(uSize.y / 1200.0, 1.0) / vec2(5.0, 2.0);
  // The rows are shifted against each other, so that the flashes do not line up.
  grid.x += hash(vec2(floor(grid.y), 7.0));
  vec2 cell = floor(grid);
  float twinkle = pow(0.5 + 0.5 * sin(uTime * 2.2 + hash(cell) * 60.0), 12.0);
  // A short soft streak, as on the crest of a ripple: whole lit cells would show as little bricks.
  float streak = smoothstep(1.0, 0.1, length((fract(grid) - 0.5) * vec2(2.2, 1.8)));
  return share * (0.25 + 3.0 * streak * twinkle * step(0.4, hash(cell + 19.0)) + 1.5 * max(waves, 0.0));
}

// The edge of the ice follows the depth, and one texel of it shows the blocks the picture was packed
// in: take the mean over the water round about instead.
float shelf(vec2 t, float depth) {
  vec2 apart = 4.0 / vec2(textureSize(uRelief, 0));
  float sum = 0.0, weight = 0.0;
  for (float i = -1.0; i <= 1.0; i += 2.0) {
    for (float j = -1.0; j <= 1.0; j += 2.0) {
      vec2 at = t + vec2(i, j) * apart;
      float share = step(textureLod(uData, at, 0.0).b, 0.02);
      sum += share * textureLod(uRelief, at, 3.0).g;
      weight += share;
    }
  }
  return weight > 0.0 ? sum / weight : depth;
}

// Metres from the shore at a place of the sea in the picture; land is the shore itself.
float offshore(vec2 at) {
  float depth = textureLod(uRelief, at, 3.0).g;
  return uSea.y * (1.0 - depth) * (1.0 - depth) * (1.0 - textureLod(uData, at, 0.0).b);
}

vec3 lake(vec2 t, vec2 dx, vec2 dy, vec2 scale, float day, float dusk) {
  vec3 r = ray(t);
  float flatways = length(r.xy), slope = -r.z / flatways;
  vec2 place = r.xy * (uCameraZ - uLake) / max(-r.z, 0.004);   // metres to the right and ahead
  float away = length(place);
  float down = slope / sqrt(1.0 + slope * slope);
  float depth = textureGrad(uRelief, t, dx, dy).g;
  // Along the tops of the trees before it that is mixed with theirs, so look a bit higher.
  vec2 clear = t + vec2(0.0, 4.0 / float(textureSize(uRelief, 0).y));
  if (textureLod(uData, t, 0.0).b > 0.02 && textureLod(uData, clear, 0.0).b < 0.02) depth = textureLod(uRelief, clear, 0.0).g;
  float sunny = sunlight(textureGrad(uShadow, t, dx, dy).rgb) * smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast());

  // Far out nothing throws a shadow, and there the pictures end.
  if (uTropic > 0.0) sunny = mix(sunny, smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast()), smoothstep(500.0, 1100.0, away));

  // The sea is wavy and bright enough to show the square blocks in which the picture of the depth was packed: foam, waves
  // and the strength of the mirror all hang on it.
  if (uSea.x > 0.0) depth = shelf(t, depth);
  float pixel = 2.0 * uTanHalf * dx.x * away;
  float crest = 0.0;
  vec4 wind = uSea.x > 0.0 ? swells(place, pixel / down, crest) : ripples(place, pixel / down);
  float waves = wind.x, seen = wind.y, tilt = wind.z, rough = wind.w;
  // Of the sea the picture has how close the shore is, as the root.
  float off = uSea.y * (1.0 - depth) * (1.0 - depth);
  // Near a shore or a rock the waves of the sea turn towards it and wrap round it, and behind it the water lies calmer.
  float line = 0.0, lee = 0.0, facing = 0.0, swell = uSea.x * uSea.z;
  if (uSea.x > 0.0) {
    float apart = 7.0 + 9.0 * swell, reach = 10.0 + 22.0 * swell;
    line = off / apart + uTime / 6.0 + 1.6 * noise(place / 24.0) + 0.5 * noise(place / 6.0);
    if (off < reach) {
      // Which way the shore lies, from how the distance to it changes a few pixels aside and nearer.
      vec2 a = t + vec2(0.005, 0.0), b = t - vec2(0.0, 0.005);
      vec3 ra = ray(a), rb = ray(b);
      vec2 u = ra.xy * (uCameraZ - uLake) / max(-ra.z, 0.004) - place, v = rb.xy * (uCameraZ - uLake) / max(-rb.z, 0.004) - place;
      float here = offshore(t), du = offshore(a) - here, dv = offshore(b) - here;
      vec2 out_ = vec2(du * v.y - dv * u.y, dv * u.x - du * v.x) * sign(u.x * v.y - u.y * v.x);
      float steep = length(out_);
      float side = steep > 0.0 ? dot(out_ / steep, vec2(-0.34, -0.94)) : 0.0;      // the way the swell goes
      float near = smoothstep(reach, 0.25 * reach, off);
      lee = near * smoothstep(0.15, 0.85, side);
      facing = near * smoothstep(0.15, 0.85, -side);
      float bend = near * smoothstep(1.5, 5.0, apart * down / pixel);
      waves = mix(waves, 0.55 * waves + (0.14 + 0.2 * swell) * cos(6.2832 * line), bend);
      waves *= 1.0 - 0.6 * lee;
      tilt *= 1.0 - 0.45 * lee;
    }
  }

  // A strong wind ruffles a sheltered lake as well.
  float calm = uShelter * smoothstep(30.0, 10.0, length(uBreeze));
  tilt *= 1.0 - calm;
  waves *= 1.0 - 0.4 * calm;

  // Ice grows from the shallows out.
  float ice = uFrozen > 0.0 ? smoothstep(-0.07, 0.07, 1.5 * uFrozen - 0.15 - 0.75 * shelf(t, depth) + 0.5 * (noise(place / 150.0 + 3.0) - 0.5) + 0.2 * (noise(place / 31.0) - 0.5)) : 0.0;

  vec3 col = vec3(0.0);
  if (ice < 0.999) {
    // Mirror: walk up the picture until the reflected ray runs into something, then close in on it.
    vec2 hit = vec2(t.x, 2.0 * uHorizon - t.y);
    // Only a lake or a canal with reed banks is still enough for that: by the sea, whose palms count as reed too, the waves hide it.
    bool still = uReeds > 0.0 && uSea.x == 0.0;
    // Below a bank that is only as high as its reed the first steps have to be short ones, and on a still canal all of
    // them. Elsewhere nothing is hit much above the mirror point, and a step of some eight pixels is short enough, so water
    // close under a shore costs no more than it has to.
    float stride = hit.y + (still ? 0.35 : 0.03) - t.y, bend = still ? 2.0 : 1.0;
    float steps = still ? 110.0 : clamp(ceil(stride * uSize.y / (scale.y * 8.0)), 16.0, 32.0);
    // Every pixel walks the same steps and gathers how much land lies on the way: steps or a verdict of its own for each
    // would stipple every edge of the reflection.
    float cover = 0.0, low = t.y;
    bool solid = false;
    for (float i = 1.0; uReflections > 0.0 && i <= steps; i++) {
      float y = t.y + stride * pow((i - 0.5) / steps, bend);
      float down = y - low, there = meets(vec2(t.x, y), away, slope, down);
      if (there > cover) {
        cover = there;
        if (!solid) hit.y = y;
      }
      if (!solid && there >= 0.5) {
        solid = true;
        float under = low;
        for (int k = 0; k < 3; k++) {
          float middle = 0.5 * (under + hit.y);
          if (meets(vec2(t.x, middle), away, slope, down) >= 0.5) hit.y = middle; else under = middle;
        }
      }
      if (cover >= 0.8) break;
      low = y;
    }
    // A slope turns the ray by twice its angle. Mostly the sides of the waves that face the camera are seen, which mirror what is higher up.
    float swing = PICTURE / uTanHalf;
    float lift = (waves * 2.4 + 0.35 * (1.0 - seen)) * tilt * swing;
    vec2 one = vec2(hit.x + 0.25 * waves * tilt * swing, max(hit.y + lift, t.y + 0.55 * (hit.y - t.y)));
    // The waves of the sea break up the disc of the Moon, which by day is faint: mirrored it would be an odd white blob.
    moonInWater = uSea.x > 0.0 ? 0.0 : 1.0 - day;
    // The sky is mirrored where it is whatever stands before it: looked up where the ray stopped, it would edge the land with a brighter strip.
    float image = 2.0 * uHorizon - t.y, above = max(image + lift, t.y + 0.55 * (image - t.y)) + 0.5 * tilt * swing;
    vec3 mirrored = skyAt(vec2(0.5 + (one.x - 0.5) / scale.x, max(above, uHorizon) / scale.y), day, dusk);
    moonInWater = 1.0;
    if (cover > 0.0) {
      // Waves draw reflections out, and the farther the ray has come, the more they blur them. One look, halfway up the
      // stretch and blurred along it: a second one costs a third of the lake.
      float blur = (1.5 + 140.0 * tilt * (1.0 - seen)) * uSize.y / 1200.0 + 0.004 * (hit.y - t.y) * uSize.y / scale.y;
      // Right under a ridge the colour is taken a little lower: at the very edge against the sky it is washed out and
      // would outline the reflection.
      vec2 at = one + vec2(0.0, 0.4 * tilt * swing), reach = vec2(0.0, 3.0 * length(dy) * blur);
      at.y += reach.y * min(textureGrad(uData, at + reach, dx, dy).b - textureGrad(uData, at - reach, dx, dy).b, 0.0);
      vec4 shore = land(at, dx * min(blur, 6.0), dy * blur * (still ? 1.0 : 3.5), day, dusk);
      mirrored = mix(mix(mirrored, shore.rgb, min(shore.a, smoothstep(0.0, 0.8, cover))), mirrored, 0.35 * rough);
    }
    // What light comes back out of the water: over the shallows that of the ground, and then ever deeper blue and green.
    float murk = 1.0 - exp(-3.0 * depth);
    vec3 own = mix(mix(uWater, vec3(0.20, 0.22, 0.16), 0.65), uWater, murk);
    // Light shines through the tops of the waves.
    if (uSea.x > 0.0) own = mix(uShallow, uWater, 1.0 - exp(-3.5 * off / uSea.y)) + uShallow * (uTropic > 0.0 ? 0.55 : 1.6) * max(waves, 0.0) * uSea.x;
    if (uTropic > 0.0) {
      // Clear water: at the edge the sand shows through, then coral and seagrass in dark patches between lanes of sand.
      float shelf = off / uSea.y;
      float reef = noise(place / vec2(31.0, 23.0) + 9.0) * 0.6 + noise(place / 9.0) * 0.28 + noise(place / 2.7) * 0.12;
      reef = smoothstep(0.50, 0.64, reef) * smoothstep(0.08, 0.30, shelf) * smoothstep(1.0, 0.55, shelf);
      own = mix(own, vec3(0.030, 0.135, 0.125), 0.45 * reef);
      own = mix(own, uSand * vec3(0.66, 0.74, 0.70), exp(-off / (0.07 * uSea.y)));
      // The ripples gather the sunlight into a net on the bottom.
      vec2 bent = place * 2.1 + 0.9 * vec2(noise(place * 1.7 + uTime * 0.4), noise(place * 1.7 + 30.0 - uTime * 0.35));
      float net = abs(noise(bent + vec2(uTime * 0.35, 0.0)) - noise(bent * 1.13 + vec2(4.0, -uTime * 0.3)));
      own *= 1.0 + 0.24 * sunny * smoothstep(0.7, 0.05, shelf) * smoothstep(0.18, 0.02, pixel / down) * (smoothstep(0.22, 0.0, net) - 0.4);
    }
    own *= illumination(vec3(0.0, 0.0, 1.0), sunny * max(sin(radians(uSunAlt)), 0.0), 1.0, 0.0, day, dusk);
    // The sides of the waves of the sea that face the camera are dark, their backs shine.
    float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(down + 0.9 * tilt * (1.0 + (uSea.x > 0.0 ? 7.0 - 3.5 * rough : 4.0) * waves), 0.0, 1.0), 5.0);
    // Along a beach the water thins out to nothing: at its very edge the sand shows with no mirror over it, farther out
    // in one place than in another, so that no ruled line parts the two.
    if (uTropic > 0.0) fresnel *= smoothstep(0.0, 1.0, (off - 2.2 * noise(place / 2.3 + uTime * 0.12) - 0.6 * noise(place / 0.7 - uTime * 0.2)) / 2.5 + 0.35);
    col = mix(own, mirrored, fresnel);
    if (uSea.x > 0.0) {
      // Lines of surf come in over the shallows, and foam stays along the shore; farther out the wind tears white crests off the waves.
      float wide = 5.0 + 34.0 * swell;
      float lull = noise(vec2(floor(line) * 7.3, 0.0) + place / 19.0);
      // The picture has the distance from the shore in steps, which a sharp front would trace.
      float share = pow(1.0 - fract(line), 2.5) * smoothstep(0.0, 0.16, fract(line)) * smoothstep(wide, 0.25 * wide, off) * smoothstep(0.75 - 0.8 * swell, 1.0 - 0.6 * swell, lull + 0.25);
      // Even a calm ocean breaks on rocks.
      float calm = uTropic > 0.0 ? 0.0 : 1.0 - swell;
      share = max(share, smoothstep(1.0 + 7.0 * swell + 2.5 * calm, 0.0, off + 2.0 * noise(place / 3.0 - uTime * 0.1)) * (0.45 + 0.5 * swell + 0.2 * calm));
      float caps = 0.45 * uSea.x * smoothstep(0.18, 0.75, uSea.x);
      share = max(share, (uTropic > 0.0 ? 0.6 : 1.1) * smoothstep(0.24 - 0.34 * caps, 0.40 - 0.34 * caps, crest) * smoothstep(0.0, 0.1, caps));
      share = max(share, 0.35 * caps * (1.0 - seen));
      // Where a wave runs into a rock it turns white, and in its lee hardly any foam is left.
      share = max(share * (1.0 - 0.7 * lee), facing * smoothstep(3.0 + 6.0 * swell, 0.0, off) * pow(1.0 - fract(line), 3.0) * (0.35 + 0.65 * swell));
      float foam = lace(place, min(share, 1.0), pixel / down);
      // Cold surf is half dissolved in the milky water round it, not hard white flecks. A storm lays the milk
      // between the flecks and takes nothing off them.
      float heavy = smoothstep(0.3, 0.7, swell);
      if (uTropic == 0.0) {
        float milk = smoothstep(0.0, 1.2, share) * (0.4 + 0.6 * noise(place * 0.45 + uTime * 0.07));
        foam = mix(mix(foam, milk, 0.55), max(foam, milk), heavy);
      }
      col = mix(col, vec3(0.70, 0.72, 0.73) * illumination(vec3(0.0, 0.0, 1.0), sunny * max(sin(radians(uSunAlt)), 0.0), 0.9, 0.0, day, dusk), (uTropic > 0.0 ? 0.9 : mix(0.72, 0.9, heavy)) * foam);
    }
    // The Sun or the Moon on the waves, below where it stands in the sky.
    if (sunny > 0.0) col += sunColor() * sunny * glints(uSun, uSunAlt, r, scale, tilt, waves);
  }
  if (ice > 0.0) {
    // Snow on it, in drifts along the wind, and between them bare ice, dark and smooth.
    vec2 q = downwind(place), g = vec2(q.x * 0.7, q.y);
    float drift = drifts(g);
    float cover = smoothstep(0.34, 0.50, drift + 0.12 * (noise(g / 2.3) - 0.5));
    // Their slopes turn to the sun or away from it, and the wind has combed the surface.
    vec2 slant = vec2(drifts(g + vec2(3.0, 0.0)), drifts(g + vec2(0.0, 3.0))) - drift;
    float close = 1.0 - smoothstep(60.0, 600.0, away);
    vec3 crust = close > 0.0 ? snowGrain(q * vec2(0.022, 0.05)) * close : vec3(0.0);
    vec3 up = normalize(vec3((-slant * 3.5 - crust.xy * 0.35) * cover, 1.0));
    // The hollows lie in the blue of the sky, if there is any.
    vec3 white = snowWhite() * mix(mix(vec3(0.80, 0.86, 0.97), vec3(0.87, 0.89, 0.92), overcast()), vec3(1.05), smoothstep(0.36, 0.72, drift)) * (1.0 + 0.10 * crust.z);
    vec3 bare = vec3(0.24, 0.30, 0.33) * (0.75 + 0.5 * noise(g / 9.0 + 7.0));
    vec3 frozen = mix(bare, white, cover) * illumination(up, sunny * sunFacing(up, cover), 1.0, cover, day, dusk);
    float glaze = (1.0 - cover) * (0.04 + 0.96 * pow(1.0 - down, 5.0));
    frozen = mix(frozen, horizonColor(day, dusk), glaze);
    // Wet and grey along its edge.
    col = mix(col, frozen * mix(0.6, 1.0, smoothstep(0.5, 1.0, ice)), ice);
  }
  // The glint of the Moon. A high Moon would not be mirrored towards the camera at all, so it counts as a low one.
  float moonlit = smoothstep(-2.0, 5.0, uMoonAlt) * uMoonLit * (1.0 - day) * (1.0 - overcast());
  if (moonlit > 0.0) col += vec3(0.30, 0.38, 0.55) * moonlit * (1.0 - 0.7 * ice)
    * glints(uMoon, min(uMoonAlt, 9.0), r, scale, tilt, waves);
  return veil(col, t, away, uLake, day, dusk);
}

// Torn clouds that drift by: along the slopes, and in the valleys where one looks down on the land. They are sampled
// at three distances, so that a mountain hides what is behind it and near ones pass faster than far ones.
vec3 rags(vec3 col, vec2 t, float away, float day, float dusk) {
  vec3 white = mix(horizonColor(day, dusk), greyColor(day) * 1.3, 0.5);
  float low = uFields > 0.5 ? -520.0 : 40.0, high = uFields > 0.5 ? -180.0 : 750.0;
  for (int i = 2; i >= 0; i--) {
    float far = i == 0 ? 1400.0 : i == 1 ? 3200.0 : 7000.0;
    if (away < far - 500.0) continue;
    vec3 at = ray(t) * far;
    float band = (at.z - low) / (high - low);
    if (band <= 0.0 || band >= 1.0) continue;
    vec2 q = vec2(at.x / 650.0 - uDrift * 3.0, at.z / 190.0) + float(i) * 17.3;
    // They change their shape while they move.
    q += 0.6 * vec2(noise(q * 0.7 + uTime * 0.012), noise(q * 0.7 - uTime * 0.009));
    float from = mix(0.72, 0.42, uRags);
    float cloud = smoothstep(from, from + 0.28, fbm(q, 5)) * smoothstep(0.0, 0.3, band) * smoothstep(1.0, 0.55, band);
    col = mix(col, white, cloud * smoothstep(far - 500.0, far + 500.0, away) * 0.9 * smoothstep(0.05, 0.7, uRags));   // thin in dry air
  }
  return col;
}

vec3 glows(vec2 t) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 d = (t - uGlowAt[i].xy) / max(uGlowAt[i].zw, vec2(1e-5));
    sum += uGlowColor[i] * exp(-dot(d, d));
  }
  return sum;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float day = smoothstep(-8.0, 8.0, uSunAlt);
  float dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));

  vec2 scale = pictureScale();
  vec2 t = vec2(0.5 + (uv.x - 0.5) * scale.x, uv.y * scale.y);
  vec2 dx = vec2(scale.x / uSize.x, 0.0);
  vec2 dy = vec2(0.0, scale.y / uSize.y);

  vec3 data = textureGrad(uData, t, dx, dy).rgb;
  float water = t.y < uShore ? 1.0 - data.b : 0.0;     // what is neither land nor sky
  float away = metres(data.r / (t.y < uShore ? 1.0 : max(data.b, 0.004)));

  if ((water > 0.004) != LAKES) discard;

  vec4 near = land(t, dx, dy, day, dusk);
  vec3 col = vec3(0.0);
  if (LAKES) col = lake(t, dx, dy, scale, day, dusk);
  else if (near.a < 0.999) col = skyAt(uv, day, dusk);
  col = mix(col, near.rgb, near.a);
  if (uRags > 0.0) {
    // The lake shows them upside down, fainter.
    if (water > 0.5) col = mix(col, rags(col, vec2(t.x, 2.0 * uHorizon - t.y), 1e5, day, dusk), 0.4);
    else col = rags(col, t, near.a < 0.5 ? 1e5 : away, day, dusk);
  }

  // The air around lit buildings, and fainter in the lake before them, unless ice covers it.
  vec3 halo = LAKES ? 0.45 * (1.0 - 0.9 * smoothstep(0.3, 0.7, uFrozen)) * glows(vec2(t.x, 2.0 * uHorizon - t.y)) : glows(t);
  col += halo * (1.0 - day) * (1.0 + uFog);
  col = precipitation(col, 3, 6, day, 3.0 * halo * (1.0 - day));
  // The night grade opens the shadows of the land and not of the sky. Far land lost in cloud or fog belongs to the sky,
  // or it would stand out of it as a pale cut-out.
  float murk = max(overcast(), uFog) * smoothstep(1500.0, 9000.0, away) * (1.0 - day);
  color = vec4(finish(col, max(near.a * (1.0 - murk), water), day), 1.0);
}`;
export const fragment = scenery(false);
export const lakeFragment = scenery(true);

// The same triangle, cut off just above the horizon; its shader discards what is no water. Cut right at it, rounding can
// leave a row of pixels that neither it nor the scenery draws: a black line along the sea.
export const lakeVertex = `${common}
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, p.y - (2.0 * (uHorizon / pictureScale().y + 2.0 / uSize.y) - 1.0) + 1.0, 1.0);
}`;

// The stars of the catalogue as points added to the finished picture, so that they cost next to nothing.
// Instance 0 is the sky, instance 1 its mirror image in the water.
export const starVertex = `${common}
layout(location = 0) in vec3 star;    // equatorial J2000
layout(location = 1) in vec2 look;    // magnitude and B-V colour, see scene/stars.py
out vec3 light;
out vec2 at;                          // of the point on the pictures
flat out float radius;                // of the point and of the core of the star, in pixels
flat out float core;
flat out float glare;
flat out float mirrored;

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // nowhere, unless the star turns out to be visible
  gl_PointSize = 1.0;
  vec3 d = uStarMatrix * star;
  if (d.z < 0.0) return;
  vec2 uv = vec2((mod(degrees(atan(d.x, d.y)) - uHeading + 540.0, 360.0) - 180.0) / float(${ACROSS}) + 0.5,
    uHorizon + degrees(asin(min(d.z, 1.0))) / float(${HIGH}));
  if (abs(uv.x - 0.5) > 0.5 || uv.y > 1.0) return;

  // The longer way through the air near the horizon takes light and makes the stars flicker.
  float air = 1.0 / (d.z + 0.025 * exp(-11.0 * d.z));
  float magnitude = look.x / 30.0 - 2.0 + 0.2 * (air - 1.0);
  float seen = smoothstep(-0.3, 1.2, faintest() - magnitude);
  vec2 q;
  seen *= (1.0 - clouds(uv, q).x * mix(0.8, 0.95, uCloud)) * (1.0 - overcast())
    * (1.0 - uFog * (1.0 - 0.5 * smoothstep(0.4, 1.0, uv.y))) * (1.0 - max(max(uRain, uSnow), uStorm));
  if (seen < 0.01) return;

  vec2 scale = pictureScale();
  at = vec2(0.5 + (uv.x - 0.5) * scale.x, uv.y * scale.y);
  if (textureLod(uData, at, 0.0).b > 0.95) return;
  vec2 fromMoon = (uv - uMoon) * vec2(uSize.x / uSize.y, 1.0);
  if (uMoonAlt > -2.0 && length(fromMoon) < 0.019) return;

  mirrored = float(gl_InstanceID);
  if (gl_InstanceID == 1) at.y = 2.0 * uHorizon - at.y;
  gl_Position = vec4((vec2(uv.x, at.y / scale.y)) * 2.0 - 1.0, 0.0, 1.0);

  float phase = hash(vec2(gl_VertexID, 5.0)) * 40.0;
  float flicker = min(0.05 + 0.05 * air, 0.4) * (0.6 * sin(uTime * 6.1 + phase) + 0.4 * sin(uTime * 9.7 + phase * 1.7));
  // A screen cannot show the range of the real brightnesses, so it is compressed and bright stars grow.
  float strength = 1.3 * pow(10.0, -0.17 * (magnitude - 1.0));
  float bv = look.y / 100.0 - 0.4;
  vec3 tint = bv < 0.4 ? mix(vec3(0.66, 0.78, 1.0), vec3(1.0, 0.98, 0.95), (bv + 0.3) / 0.7)
    : mix(vec3(1.0, 0.98, 0.95), vec3(1.0, 0.68, 0.40), min((bv - 0.4) / 1.3, 1.0));
  light = tint * strength * seen * (1.0 + flicker) * mix(1.0, 0.45, mirrored);
  core = max(uSize.y / 900.0, 0.8) * (0.72 + 0.20 * max(2.5 - magnitude, 0.0));
  glare = 0.10 * smoothstep(2.5, 0.0, magnitude);
  radius = ceil(core * (glare > 0.0 ? 8.0 : 3.5));
  gl_PointSize = 2.0 * radius;
}`;

export const starFragment = `${common}
in vec3 light;
in vec2 at;
flat in float radius;
flat in float core;
flat in float glare;
flat in float mirrored;
out vec4 color;

void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0 * radius;
  vec2 t = at + vec2(p.x, -p.y) / uSize * pictureScale();
  vec3 data = textureLod(uData, t, 0.0).rgb;
  float free = 1.0 - data.b;
  if (mirrored > 0.0) {
    free = t.y < uShore ? 1.0 - data.b : 0.0;
    p.x += 2.0 * (noise(vec2(t.x * 260.0 + uTime * 0.5, t.y * 900.0)) - 0.5) * core;
    p.y *= 0.5;   // ripples draw reflections out
  }
  float r = length(p) / core;
  float shape = exp(-0.5 * r * r) + glare * max(exp(-r * 0.7) - 0.004, 0.0);
  color = vec4(light * shape * free, 0.0);
}`;

// The trees in the foreground, see trees.js: one sprite each, bending with the wind.
export const MOST_TREES = 12;
const TREE_STEPS = 8;      // pieces a trunk is bent in
export const TREE_VERTICES = 2 * TREE_STEPS + 2;

export const treeVertex = `${common}
uniform vec4 uPlaces[${MOST_TREES}];   // left, bottom, width, height on the screen
uniform vec4 uCells[${MOST_TREES}];    // the same on the sheet
uniform float uBends[${MOST_TREES}];   // how much the wind moves them; ground and rocks stay
uniform float uHubs[${MOST_TREES}];    // of palms: how high the heart of the crown is, 0..1, otherwise 0
uniform vec2 uSways[${MOST_TREES}];    // how far each leans and how hard the air tears at it, see sway.js
uniform vec3 uColours[${3 * MOST_TREES}];  // three for the leaves of each
out vec2 at;              // in the sprite, 0..1
flat out vec4 cell;
flat out float bends;
flat out mat3 colours;
flat out float swaying;
flat out float phase;
flat out vec2 hub;        // its height, and how wide the sprite is for its height

void main() {
  vec4 place = uPlaces[gl_InstanceID];
  cell = uCells[gl_InstanceID];
  at = vec2(gl_VertexID & 1, float(gl_VertexID / 2) / float(${TREE_STEPS}));
  phase = hash(vec2(gl_InstanceID, 77.0)) * 40.0;
  bends = uBends[gl_InstanceID];
  hub = vec2(uHubs[gl_InstanceID], place.z * uSize.x / (place.w * uSize.y));
  colours = mat3(uColours[gl_InstanceID * 3], uColours[gl_InstanceID * 3 + 1], uColours[gl_InstanceID * 3 + 2]);
  vec2 sway = bends * uSway * uSways[gl_InstanceID];
  swaying = sway.y;
  vec2 p = place.xy + at * place.zw;
  p.x += sway.x * 0.035 * at.y * at.y * place.w * uSize.y / uSize.x;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const treeFragment = `${common}${lighting}
uniform sampler2D uColor;
uniform sampler2D uShape;
uniform float uTreeSnow;  // how much snow lies on them, 0..1
uniform float uGreen;     // 1 on the sheets without snow
uniform float uShown;     // less than 1 while they fade
in vec2 at;
flat in vec4 cell;
flat in float bends;
flat in mat3 colours;
flat in float swaying;
flat in float phase;
flat in vec2 hub;
out vec4 color;

// The leaves of a palm turn away from the wind: those against it are folded back over the crown, those behind it stream
// out, all the more towards their tips, and each beats in its own time.
vec2 streaming(vec2 at) {
  vec2 arm = (at - vec2(0.5, hub.x)) * vec2(hub.y, 1.0);
  float out_ = length(arm), span = min(out_ / 0.36, 1.15);
  float leaf = atan(arm.y, arm.x + 1e-5);
  float wind = swaying * uWind / (length(uBreeze) + 8.0);
  float beat = 0.6 * sin(uTime * 2.1 + phase + 2.0 * cos(leaf) + 1.5 * sin(2.0 * leaf) - 2.5 * span) + 0.4 * sin(uTime * 4.7 + phase * 1.7 + 3.0 * sin(leaf) - 4.0 * span);
  float crown = smoothstep(-0.42, -0.10, arm.y);   // the trunk is moved elsewhere
  vec2 blown = vec2(0.050 * wind, -0.012 * abs(wind) - 0.010 * swaying) * span * span;
  blown += vec2(-arm.y, arm.x) / max(out_, 0.02) * span * span * 0.013 * sqrt(max(swaying, 0.0)) * beat;
  // Nothing may be blown over the edge of the sprite, where it would be cut off.
  vec2 within = smoothstep(0.0, 0.16, at) * smoothstep(1.0, 0.84, at);
  return at - crown * min(within.x, mix(within.y, 1.0, step(at.y, 0.5))) * blown / vec2(hub.y, 1.0);
}

void main() {
  // The boughs nod, the more the farther out they are. Neighbours have to move almost alike: where the beat changes
  // within a few leaves, the picture is stretched and squeezed, and leaves and snow ripple like water.
  float reach = (at.x - 0.5) * (at.x - 0.5) * 4.0;
  float beat = phase + at.y * 2.5 + (at.x < 0.5 ? 0.0 : 2.0);
  float nod = 0.7 * sin(uTime * 2.3 + beat) + 0.3 * sin(uTime * 3.9 + beat * 1.3);
  vec2 from = at + vec2(0.25, 1.0) * min(swaying, 1.6) * reach * 0.012 * nod;   // more would tear the picture
  if (hub.x > 0.0) from = streaming(at);
  if (hub.x < 0.0) {
    // The grass along the bottom gives way, its tips the most; gusts run along it.
    float x = at.x * hub.y;   // in heights of the sprite, which is about a metre
    float gust = 0.6 * noise(vec2(x * 1.3 - 0.5 * uAir.x, 3.0 + 0.5 * uAir.y)) + 0.4 * noise(vec2((x - uAir.x) * 0.15, 9.0));
    float blown = uSway * push(length(uBreeze) + uSquall * gust) * (1.0 - 0.7 * uTreeSnow);   // snow weighs it down
    float flutter = sin(uTime * 2.6 + 9.0 * gust + 3.0 * x);
    // The air is never quite still: these blades stir in a calm too, only just.
    float off = blown * (0.30 * push(uWind) * (gust - 0.1) + 0.03 * flutter)
      + 0.045 * (noise(vec2(x, uTime * 0.6)) - 0.5) * uSway * (0.35 + 0.65 * smoothstep(1.0, 6.0, length(uBreeze)));
    from.x -= sign(cell.z) * off * at.y * at.y / hub.y;
  }
  vec2 t = cell.xy + clamp(from, 0.0, 1.0) * cell.zw;
  // Beyond the sprite there is nothing; its edge would be drawn out into stripes.
  if (hub.x > 0.0 && from != clamp(from, 0.0, 1.0)) discard;
  vec4 seen = texture(uColor, t, -0.6);
  if (seen.a < 0.01) discard;

  float day = smoothstep(-8.0, 8.0, uSunAlt);
  float dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  vec3 shape = texture(uShape, t, -0.6).rgb;
  vec2 n = (shape.rg * 2.0 - 1.0) * vec2(sign(cell.z), 1.0);
  float near = sqrt(max(1.0 - dot(n, n), 0.0));   // the normal towards the camera
  vec3 ahead = direction(0.0, uHeading);
  vec3 normal = normalize(vec3(ahead.y, -ahead.x, 0.0) * n.x - ahead * near + vec3(0.0, 0.0, n.y));

  vec3 albedo = seen.rgb / seen.a;
  float snow;
  float leaf = 0.0;
  if (uGreen > 0.5) {
    // Leaves are grey and say which of the colours they get.
    leaf = smoothstep(0.08, 0.20, shape.b);
    float tone = (shape.b - 0.25) / 0.75;
    vec3 tint = mix(mix(colours[0], colours[1], clamp(tone / 0.65, 0.0, 1.0)), colours[2], smoothstep(0.66, 0.80, tone));
    albedo *= mix(vec3(1.0), tint * 2.0, leaf);
    // Fresh snow in patches on what looks up; the wind shakes most of it off the trees.
    float lies = uTreeSnow * uTreeSnow * (bends > 0.0 ? 0.65 : 0.85);
    vec2 g = mat2(0.8, 0.6, -0.6, 0.8) * t * vec2(1.5, 1.0);   // turned, or the patches would have straight edges
    float grain = 0.6 * noise(g * 60.0) + 0.4 * noise(g * 280.0);
    snow = min(lies * 4.0, 0.95) * smoothstep(1.0 - lies, 1.25 - lies, 0.5 * max(n.y, 0.0) + 0.5 * grain);
    albedo = mix(albedo, snowWhite() * 1.25, snow);
  } else {
    // The last snow lies on top; where it is gone the wood and the needles below show.
    snow = shape.b * smoothstep(1.0 - 1.4 * uTreeSnow, 1.35 - 1.45 * uTreeSnow, 0.25 + 0.75 * max(n.y, 0.0));
    // In a thaw that is most of them, and last year's grass.
    vec3 bare = bends > 0.0 ? vec3(0.20, 0.25, 0.15) : vec3(0.36, 0.33, 0.15);
    bare = mix(bare, vec3(0.11, 0.14, 0.10), smoothstep(0.4, 0.8, uTreeSnow));
    albedo *= mix(vec3(1.0), bare, max(shape.b - snow, 0.0));
    albedo *= mix(vec3(1.0), snowWhite() * (bends > 0.0 ? 1.3 : 1.16), snow);
  }
  // A crown shades itself: lower down and in its hollows.
  float sun = bends > 0.0 ? mix(0.45, 1.1, smoothstep(0.05, 0.75, from.y + 0.45 * (noise(t * vec2(90.0, 60.0)) - 0.5))) : 1.0;
  if (bends == 0.0 && snow > 0.0) {
    // The snow on the ground is seen from low above it: what lies farther up the picture is farther away.
    float level = snow * smoothstep(0.7, 0.92, n.y);   // not on the boulders
    vec2 q = vec2(from.x - 0.5, 1.0) * abs(cell.z) / cell.w / (1.25 - from.y);
    vec3 crust = snowGrain(q * vec2(1.1, 2.2)) * level;
    float ridge = noise(q * vec2(3.0, 9.0) + 2.0 * noise(q * 2.0)) - 0.5;
    vec3 right = vec3(ahead.y, -ahead.x, 0.0);
    normal = normalize(normal - right * (crust.x * 0.9 + 0.35 * ridge * level) - ahead * (crust.y * 0.9 + 0.8 * ridge * level));
    albedo *= 1.0 + 0.12 * crust.z;
    // What stands around casts soft shadows on it.
    sun = mix(1.0, smoothstep(0.25, 0.6, noise(q * vec2(1.3, 2.6) + 5.0) * 0.7 + noise(q * vec2(5.0, 11.0)) * 0.3), 0.6 * level);
    float glint = smoothstep(0.996, 1.0, hash(gl_FragCoord.xy / 1.5)) * smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast());
    albedo += glint * sun * level * 0.3;
  }
  albedo *= 1.0 - 0.2 * uRain;

  vec3 lit = albedo * illumination(normal, sunFacing(normal, snow) * sun, 1.0, snow, day, dusk);
  // With the Sun behind them the thin outer parts light up, and green ones glow all over, most of all leaves.
  float behind = max(dot(ahead, direction(max(uSunAlt, 2.0), uSunAz)), 0.0);
  float through = pow(1.0 - near, 2.0) * (0.3 + 0.3 * snow) + uGreen * (0.2 + 0.25 * leaf) * (1.0 - snow);
  lit += albedo * sunColor() * behind * behind * through * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - overcast());
  // By day light bounces about between the snowy boughs, which makes the shade on their snow less blue. A bit darker, or the sunny side would be plain white.
  float bounced = snow * day * (1.0 - dusk);
  lit = mix(lit, vec3(dot(lit, vec3(0.25, 0.65, 0.10))) * vec3(0.97, 1.0, 1.06), 0.45 * bounced) * (1.0 - 0.12 * bounced);
  lit = mix(lit, horizonColor(day, dusk), 0.28 * uFog);
  color = vec4(finish(precipitation(lit, 2, 4, day, vec3(0.0)), 1.0, day), 1.0) * seen.a * uShown;
}`;

// Red deer in the foreground, see deer.js: capsules, each round towards the viewer, melted into one body.
export const DEER_BOX = [-1.05, -0.06, 2.95, 2.55];   // left, bottom, width, height around one, in shoulder heights
export const deerVertex = `${common}
uniform vec4 uBox;     // the same on the screen, 0..1; the width is negative when it looks to the left
uniform float uTall;   // less high for one without antlers
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID / 2);
  at = vec2(${DEER_BOX[0].toFixed(3)}, ${DEER_BOX[1].toFixed(3)}) + corner * vec2(${DEER_BOX[2].toFixed(3)}, uTall);
  gl_Position = vec4((uBox.xy + corner * uBox.zw) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const deerFragment = `${common}${lighting}
uniform vec4 uEnds[${MOST_PARTS}];    // of the capsules
uniform vec4 uLooks[${MOST_PARTS}];   // radius at each end, material, nearness
uniform float uParts;
uniform vec2 uMuzzle;
uniform vec2 uEye;
uniform vec2 uRump;
uniform float uBelly;      // how high it is above the ground
uniform float uSpots;      // of a calf in its first summer
uniform float uVelvet;     // on antlers that still grow
uniform float uPixel;      // of a screen pixel in shoulder heights
uniform float uFacing;     // 1 to the right, -1 to the left
in vec2 at;
out vec4 color;

void main() {
  vec2 p = at;
  // Every part is a height towards the viewer. The highest shows, and near the seams they blend, so that the limbs
  // grow out of the body and overlap one another.
  float outline = 1e3, total = 1e-20, far = 0.0, mane = 0.0, leg = 0.0, hoof = 0.0, contact = 0.0;
  vec3 round = vec3(0.0);
  float horn = 0.0, hornFar = 0.0, hornThick = 0.01;
  vec3 hornRound = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < int(uParts); i++) {
    vec4 e = uEnds[i], look = uLooks[i];
    vec2 ab = e.zw - e.xy;
    float t = clamp(dot(p - e.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float radius = mix(look.x, look.y, t);
    vec2 off = p - e.xy - ab * t;
    float away = length(off);
    if (look.z == 2.0) {
      // Tines thinner than a pixel are drawn fainter instead.
      float drawn = max(radius, 0.6 * uPixel);
      float share = clamp((drawn - away) / uPixel + 0.5, 0.0, 1.0) * radius / drawn;
      if (share > 0.02 && share >= 0.7 * horn) {
        float s = min(away / drawn, 1.0);
        hornRound = vec3(off / max(away, 1e-5) * s, sqrt(1.0 - s * s));
        hornFar = step(look.w, 0.0);
        hornThick = radius;
      }
      horn = max(horn, share);
      continue;
    }
    outline = min(outline, away - radius);
    float s = min(away / radius, 1.0), up = sqrt(1.0 - s * s);
    float weight = exp(26.0 * (look.w + 0.8 * radius * up - 3.0 * max(away - radius, 0.0)));
    total += weight;
    round += weight * vec3(off / max(away, 1e-5) * s, up);
    far += weight * step(look.w, -0.01);
    mane += weight * float(look.z == 3.0);
    leg += weight * float(look.z == 4.0);
    hoof += weight * float(look.z == 1.0);
    if (look.z == 1.0) contact = max(contact, exp(-pow((p.x - e.x) / 0.085, 2.0) - pow((p.y - 0.03) / 0.024, 2.0)) * smoothstep(0.12, 0.05, e.y));
  }
  far /= total; mane /= total; leg /= total; hoof /= total;
  round = normalize(round / total + vec3(0.0, 0.0, 1e-3));
  // A coat has a ragged edge, a mane more so.
  outline += (noise(p * vec2(70.0, 45.0)) - 0.5) * (0.006 + 0.034 * mane);
  float body = smoothstep(0.7 * uPixel, -0.7 * uPixel, outline);
  // Grass stands in front of the hooves.
  float grass = 0.030 + 0.09 * noise(vec2(p.x * 23.0, 3.0)) * noise(vec2(p.x * 61.0, 7.0));
  float clear = smoothstep(grass - uPixel, grass + uPixel, p.y);
  // The shadow is thrown away from the Sun, longer when it stands low, and softens under cloud.
  vec3 ahead = direction(0.0, uHeading);
  float sunny = smoothstep(-2.0, 6.0, uSunAlt) * (1.0 - overcast());
  float aside = dot(vec3(ahead.y, -ahead.x, 0.0), direction(max(uSunAlt, 2.0), uSunAz));
  float cast_ = -aside * uFacing * clamp(12.0 / max(uSunAlt, 12.0), 0.2, 1.0) * 0.45 * sunny;
  float shade = (0.25 + 0.20 * sunny) * exp(-pow((p.x - cast_) / (0.68 + 0.4 * abs(cast_)), 2.0) - pow((p.y - 0.03) / 0.05, 2.0));
  shade = max(shade, 0.55 * contact);
  float opaque = max(body, horn) * clear;
  if (max(opaque, shade) < 0.004) discard;

  // The far antler stands behind the head.
  float antler = horn * (1.0 - hornFar * body);
  bool bone = antler > 0.5 * body;
  vec3 n = bone ? hornRound : round;
  vec3 normal = vec3(ahead.y, -ahead.x, 0.0) * n.x * uFacing - ahead * n.z + vec3(0.0, 0.0, n.y);

  // Red brown in summer, grey brown in winter, darker along the back.
  float winter = max(uSeason.z, uSeason.y * 0.7);
  vec3 coat = mix(vec3(0.215, 0.146, 0.092), vec3(0.182, 0.147, 0.116), winter);
  float strands = noise(vec2(p.x * 26.0 + p.y * 14.0, p.y * 95.0 - p.x * 40.0));
  float fur = strands * 0.5 + noise(p * vec2(9.0, 7.0)) * 0.5;
  coat *= 0.72 + 0.56 * fur;
  float trunk = smoothstep(0.55, 0.40, p.x) * (1.0 - leg) * (1.0 - far);
  coat *= 1.0 - 0.30 * trunk * smoothstep(0.86, 0.98, p.y);
  // A pale belly and inside of the thighs, a shaggy dark neck, legs of grey brown.
  coat = mix(coat, vec3(0.36, 0.30, 0.22) * (0.8 + 0.4 * fur), 0.55 * trunk * smoothstep(uBelly + 0.13, uBelly + 0.03, p.y) * smoothstep(-0.35, -0.75, n.y));
  // Rows of pale spots along the back of a small calf.
  if (uSpots > 0.0) {
    vec2 cell = p * vec2(9.5, 11.5) + vec2(0.5 * floor(p.y * 11.5), 0.0);
    vec2 aside_ = fract(cell) - 0.5 + 0.35 * (vec2(hash(floor(cell)), hash(floor(cell) + 57.0)) - 0.5);
    coat = mix(coat, vec3(0.50, 0.42, 0.30), 0.8 * uSpots * trunk * smoothstep(0.30, 0.16, length(aside_)) * smoothstep(uBelly + 0.10, uBelly + 0.20, p.y));
  }
  coat = mix(coat, vec3(0.115, 0.085, 0.062) * (0.6 + 0.8 * noise(vec2(p.x * 60.0 - p.y * 18.0, p.y * 16.0))), (0.62 + 0.18 * winter) * mane);
  coat = mix(coat, vec3(0.125, 0.092, 0.066) * (0.8 + 0.4 * fur), 0.8 * leg);
  // The cream patch on the rump has a dark border.
  float patch_ = length((p - uRump) * vec2(1.25, 0.85)) + 0.05 * (fur - 0.5);
  coat *= 1.0 - 0.22 * smoothstep(0.06, 0.0, abs(patch_ - 0.165)) * (1.0 - leg);
  coat = mix(coat, vec3(0.36, 0.285, 0.185) * (0.7 + 0.6 * fur), 0.75 * smoothstep(0.155, 0.08, patch_) * (1.0 - leg));
  // Greyer in the face, pale about the lips; the nose is black.
  float face = length(p - mix(uEye, uMuzzle, 0.45));
  coat = mix(coat, vec3(0.20, 0.155, 0.115) * (0.8 + 0.4 * fur), 0.6 * smoothstep(0.17, 0.08, face));
  coat = mix(coat, vec3(0.40, 0.35, 0.28), 0.65 * smoothstep(0.085, 0.045, length(p - uMuzzle + vec2(0.01, 0.025))));
  coat = mix(coat, vec3(0.030, 0.025, 0.022), smoothstep(0.036, 0.020, length(p - uMuzzle - vec2(0.012, 0.008))));
  coat = mix(coat, vec3(0.012, 0.009, 0.008), smoothstep(0.014 + 0.6 * uPixel, 0.014 - 0.6 * uPixel, length(p - uEye)));
  coat = mix(coat, vec3(0.045, 0.036, 0.030), hoof);
  // Beams are dark and rough, the ends of the tines rubbed pale.
  if (bone) coat = uVelvet > 0.5 ? vec3(0.15, 0.115, 0.085) * (0.8 + 0.4 * fur) : mix(vec3(0.17, 0.12, 0.080), vec3(0.50, 0.43, 0.32), smoothstep(0.010, 0.004, hornThick)) * (0.8 + 0.4 * fur) * (1.0 - 0.35 * hornFar);
  // Little light gets in under the body and between the legs.
  float open = bone ? 1.0 : mix(1.0, 0.45, far) * mix(1.0, 0.62, smoothstep(uBelly + 0.16, uBelly + 0.02, p.y) * smoothstep(uBelly - 0.20, uBelly, p.y) * smoothstep(0.62, 0.45, abs(p.x))) * mix(0.70, 1.0, smoothstep(-0.9, 0.3, n.y));
  // The body keeps the sun off what is under it, too.
  float reached = bone ? 1.0 : open * open;
  float out_ = 1.0 - n.z;

  float day = smoothstep(-8.0, 8.0, uSunAlt);
  float dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  vec3 albedo = coat * (1.0 - 0.2 * uRain);
  vec3 lit = albedo * illumination(normal, sunFacing(normal, 0.25) * reached, open, 0.0, day, dusk);
  // With the Sun behind them their outline lights up.
  float behind = max(dot(ahead, direction(max(uSunAlt, 2.0), uSunAz)), 0.0);
  lit += albedo * sunColor() * behind * behind * out_ * out_ * 0.8 * reached * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - overcast());
  lit = mix(lit, horizonColor(day, dusk), 0.28 * uFog);
  vec3 seen = finish(precipitation(lit, 2, 4, day, vec3(0.0)), 1.0, day);
  float alpha = opaque + (1.0 - opaque) * shade;
  color = vec4(seen * opaque, alpha);
}`;

// The birds, see birds.js: one square each, in which its pieces are laid over one another, the farthest first.
export const BIRD_REACH = 1.75;   // half the side of the square in half wingspans
export const birdVertex = `${common}
uniform vec2 uPlace;    // on the screen, 0..1
uniform float uHalf;    // half the wingspan in heights of the screen
out vec2 at;
void main() {
  at = (vec2(gl_VertexID & 1, gl_VertexID / 2) * 2.0 - 1.0) * ${BIRD_REACH.toFixed(2)};
  gl_Position = vec4((uPlace + at * uHalf * vec2(uSize.y / uSize.x, 1.0)) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const birdFragment = `${common}${lighting}${air}
uniform vec4 uFirst[${MOST_PIECES}];     // two corners, or the ends of a capsule
uniform vec4 uSecond[${MOST_PIECES}];    // two more, or its radii
uniform vec4 uTints[${MOST_PIECES}];     // colour, and 1 if it is flat
uniform vec3 uNormals[${MOST_PIECES}];   // to the right, up and towards the viewer
uniform float uPieces;
uniform float uHalf;
uniform float uShown;
uniform float uAway;       // metres
in vec2 at;
out vec4 color;

void main() {
  float pixel = 1.0 / (uHalf * uSize.y);
  vec4 sum = vec4(0.0);
  vec3 normal = vec3(0.0);
  for (int i = 0; i < int(uPieces); i++) {
    vec4 a = uFirst[i], b = uSecond[i];
    vec3 n = uNormals[i];
    float cover;
    if (uTints[i].w > 0.5) {
      vec2 corners[4] = vec2[4](a.xy, a.zw, b.xy, b.zw);
      vec2 c = b.xy - a.xy, d = b.zw - a.zw;
      float turn = c.x * d.y - c.y * d.x < 0.0 ? -1.0 : 1.0;
      // Seen from its edge a piece is all edges, and only its box says where it ends.
      vec2 low = min(min(a.xy, a.zw), min(b.xy, b.zw)), high = max(max(a.xy, a.zw), max(b.xy, b.zw));
      vec2 box = min(at - low, high - at);
      float inside = min(box.x, box.y);
      for (int k = 0; k < 4; k++) {
        vec2 from = corners[k], along = corners[(k + 1) % 4] - from;
        inside = min(inside, turn * (along.x * (at.y - from.y) - along.y * (at.x - from.x)) / max(length(along), 1e-5));
      }
      // A little over their edges, or the seams between two of them show.
      cover = clamp(inside / pixel + 0.75, 0.0, 1.0);
    } else {
      vec2 along = a.zw - a.xy;
      float t = clamp(dot(at - a.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
      vec2 off = at - a.xy - along * t;
      float radius = mix(b.x, b.y, t), drawn = max(radius, 0.45 * pixel);
      cover = clamp((drawn - length(off)) / pixel + 0.5, 0.0, 1.0) * min(radius / drawn + 0.35, 1.0);
      vec2 s = off / drawn;
      // Bones and feathers are as light as the wing they belong to.
      n = mix(n, vec3(s, sqrt(max(1.0 - dot(s, s), 0.0))), smoothstep(0.028, 0.034, max(b.x, b.y)));
    }
    sum = mix(sum, vec4(uTints[i].rgb, 1.0), cover);
    normal = mix(normal, n, cover);
  }
  if (sum.a < 0.01) discard;
  // Behind the land that is nearer than the bird; water and sky never are.
  vec2 scale = pictureScale();
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * scale.x, gl_FragCoord.y / uSize.y * scale.y);
  vec3 data = textureLod(uData, t, 0.0).rgb;
  float seen = data.b < 0.5 || metres(data.r / max(data.b, 0.004)) > uAway ? 1.0 : 0.0;
  if (seen == 0.0) discard;

  vec3 ahead = direction(0.0, uHeading), aside = vec3(ahead.y, -ahead.x, 0.0);
  normal = normalize(normal + vec3(0.0, 0.0, 1e-3));
  vec3 turned = aside * normal.x - ahead * normal.z + vec3(0.0, 0.0, normal.y);
  float day = smoothstep(-8.0, 8.0, uSunAlt), dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  vec3 albedo = sum.rgb / sum.a;
  // Light comes through the feathers, and up from the bright land and water.
  float sunny = max(sunFacing(turned, 0.0), 0.45 * sunFacing(-turned, 0.0));
  vec3 lit = albedo * (illumination(turned, sunny, 1.0, 0.0, day, dusk) + 0.30 * horizonColor(day, dusk));
  lit = mix(lit, horizonColor(day, dusk), 0.06 + 0.5 * uFog);
  // Only owls are about at night, and without a little light of their own they are lost in it.
  lit += 0.05 * albedo * (1.0 - day);
  float alpha = sum.a * uShown;
  color = vec4(finish(precipitation(lit, 2, 4, day, vec3(0.0)), 1.0, day) * alpha, alpha);
}`;

// The sails of windmills, turning before the baked towers: a flat square around each hub, and once more in the water.
export const MOST_SAILS = 16;
export const sailVertex = `${common}
uniform vec4 uHubs[${MOST_SAILS}];   // metres to the right, ahead and up from the camera, and the angle
uniform vec2 uArms[${MOST_SAILS}];   // an arm lying level: metres to the right and ahead
uniform float uMills;
out vec2 at;          // around the hub, in lengths of an arm
out vec3 spot;        // from the camera
flat out float angle;
flat out float mirrored;
flat out vec2 arm;
void main() {
  int i = gl_InstanceID % int(uMills);
  mirrored = gl_InstanceID < int(uMills) ? 0.0 : 1.0;
  vec4 hub = uHubs[i];
  angle = hub.w;
  arm = uArms[i];
  at = (vec2(gl_VertexID & 1, gl_VertexID / 2) * 2.0 - 1.0) * 1.03;
  spot = hub.xyz + vec3(arm * at.x, length(arm) * at.y);
  vec3 p = spot;
  // In the water stands what is as far below its surface.
  if (mirrored > 0.5) p.z = -p.z - 2.0 * (uCameraZ - uLake);
  // As ray() the other way round; the depth in w keeps the perspective right across the square.
  vec2 t = vec2(0.5 + p.x / (2.0 * uTanHalf * p.y), uHorizon + p.z * PICTURE / (2.0 * uTanHalf * p.y));
  vec2 scale = pictureScale();
  gl_Position = vec4(vec2((t.x - 0.5) / scale.x * 2.0, t.y / scale.y * 2.0 - 1.0) * p.y, 0.0, p.y);
}`;

export const sailFragment = `${common}${lighting}${air}
in vec2 at;
in vec3 spot;
flat in float angle;
flat in float mirrored;
flat in vec2 arm;
out vec4 color;

// The share of a pixel, wide across, that a bar covers.
float bar(float off, float thick, float wide) {
  return clamp((0.5 * thick - abs(off)) / wide + 0.5, 0.0, 1.0) * min(thick / wide, 1.0);
}

// The same for bars that repeat at every whole number.
float bars(float x, float thick, float wide) {
  vec2 e = x + vec2(0.5, -0.5) * wide;
  vec2 sum = floor(e) * thick + min(fract(e), thick);
  return (sum.x - sum.y) / wide;
}

// What covers a pixel this large at a point around the hub: the wood of the spars, the boards before them, everything.
vec3 wood(vec2 p, vec2 dx, vec2 dy, out vec2 q) {
  // Along one of the four arms, and across it.
  vec2 along = vec2(cos(angle), sin(angle));
  q = vec2(dot(p, along), dot(p, vec2(-along.y, along.x)));
  if (abs(q.y) > abs(q.x)) { q = vec2(q.y, -q.x); along = vec2(-along.y, along.x); }
  if (q.x < 0.0) { q = -q; along = -along; }
  vec2 across = vec2(-along.y, along.x);
  vec2 wide = max(vec2(abs(dot(dx, along)) + abs(dot(dy, along)), abs(dot(dx, across)) + abs(dot(dy, across))), 1e-4);

  // The spar with a board along its front, and behind it a lattice for the cloth.
  float spar = bar(q.y, mix(0.036, 0.018, q.x), wide.y) * step(q.x, 1.0);
  float reach = clamp((q.x - 0.16) / wide.x + 0.5, 0.0, 1.0) * clamp((0.99 - q.x) / wide.x + 0.5, 0.0, 1.0);
  float board = reach * bar(q.y - 0.028, 0.034, wide.y);
  float rungs = bars(q.x / 0.031, 0.17, wide.x / 0.031) * bar(q.y + 0.078, 0.150, wide.y);
  float rails = bar(q.y + 0.060, 0.0055, wide.y) + bar(q.y + 0.105, 0.0055, wide.y) + bar(q.y + 0.150, 0.0075, wide.y);
  float lattice = reach * (1.0 - (1.0 - rungs) * (1.0 - min(rails, 1.0)));
  float solid = max(spar, clamp((0.045 - length(p)) / wide.y + 0.5, 0.0, 1.0));
  return vec3(solid, board, 1.0 - (1.0 - solid) * (1.0 - board) * (1.0 - lattice));
}

void main() {
  vec2 scale = pictureScale();
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * scale.x, gl_FragCoord.y / uSize.y * scale.y);
  vec2 dx = dFdx(at), dy = dFdy(at);
  vec3 data = texture(uData, t).rgb, parts;
  vec2 q;
  float away = length(spot), shown, strength = 1.0;
  if (mirrored > 0.5) {
    // Broken by the same waves as the mirror image of the tower, see lake().
    if (t.y > uHorizon) discard;
    vec3 r = ray(t);
    vec2 place = r.xy * (uCameraZ - uLake) / max(-r.z, 0.004);
    float down = -r.z / length(r);
    vec4 wind = ripples(place, 2.0 * uTanHalf * scale.x / uSize.x * length(place) / down);
    // From lengths of the picture to those of an arm.
    vec2 swing = PICTURE / uTanHalf * wind.z * abs(vec2(dx.x, dy.y)) * uSize / scale;
    float blur = (1.5 + 140.0 * wind.z * (1.0 - wind.y)) * uSize.y / 1200.0;
    vec2 p = at + vec2(0.25 * wind.x, 0.9 * wind.x + 0.35 * (1.0 - wind.y)) * swing;
    dx *= min(blur, 6.0);
    dy *= blur;
    parts = 0.5 * (wood(p, dx, dy, q) + wood(p + vec2(0.0, 0.8 * swing.y), dx, dy, q));
    strength = 0.02 + 0.98 * pow(1.0 - min(down + 0.9 * wind.z, 1.0), 5.0);
    shown = (1.0 - data.b) * (1.0 - 0.85 * wind.w) * (1.0 - smoothstep(0.1, 0.5, uFrozen)) * strength / (strength + 0.06);
  } else {
    parts = wood(at, dx, dy, q);
    // Hidden by what is nearer.
    shown = metres(data.r / (t.y < uShore ? 1.0 : max(data.b, 0.004))) < 0.93 * away ? 1.0 - data.b : 1.0;
  }
  if (parts.z * shown < 0.004) discard;
  vec3 albedo = mix(mix(vec3(0.25, 0.20, 0.155), vec3(0.30, 0.27, 0.23), parts.y), vec3(0.115, 0.090, 0.072), parts.x) * (1.0 - 0.2 * uRain);
  // Weathered: grain along the wood, no two rungs and boards alike, and under the spar the lattice lies in its shade.
  float grain = 0.6 * noise(q * vec2(7.0, 230.0) + 20.0) + 0.4 * noise(q * vec2(30.0, 60.0) + 50.0);
  float each = hash(vec2(floor(q.x / 0.031 + 0.5), 3.0));
  albedo *= (0.72 + 0.56 * grain) * mix(0.80 + 0.40 * each, 1.0, max(parts.x, parts.y));
  albedo *= 1.0 - 0.35 * (1.0 - parts.x) * (1.0 - parts.y) * smoothstep(-0.055, -0.015, q.y);
  albedo *= 1.0 + 0.35 * parts.x * smoothstep(-0.02, 0.02, q.y);

  float day = smoothstep(-8.0, 8.0, uSunAlt);
  float dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  vec3 ahead = direction(0.0, uHeading);
  vec3 normal = normalize(vec3(ahead.y, -ahead.x, 0.0) * arm.y - ahead * arm.x);
  // Thin wood: with the Sun behind it some of the light still comes round its edges.
  float facing = max(sunFacing(normal, 0.0), 0.45 * sunFacing(-normal, 0.0));
  vec3 lit = veil(albedo * illumination(normal, facing, 0.95, 0.0, day, dusk), t, away, uCameraZ + spot.z, day, dusk);
  vec3 seen = finish(precipitation(lit * strength, 3, 6, day, vec3(0.0)), 1.0, day);
  color = vec4(seen, 1.0) * parts.z * shown;
}`;

// Smoke from the chimneys, a strip along the way it takes from each. The warm air carries it up ever more slowly, the wind
// along, and it takes in the air around it, so it grows wide and thin.
export const MOST_SMOKE = 24;
const SMOKE_STEPS = 22;
export const SMOKE_VERTICES = 2 * SMOKE_STEPS + 2;

export const smokeVertex = `${common}
uniform vec4 uStacks[${MOST_SMOKE}];   // metres to the right, ahead and up from the camera, and how much comes out
uniform float uPuffed;    // metres the smoke has gone by now
out float side;           // across the strip, -1..1
out float gone;           // metres from the chimney along its way
out float wide;           // half the width of the strip there, in metres
out float thick;          // how much of the light it takes in the middle
out float up;             // metres from the camera
flat out float away;
flat out float each;

// Where the smoke is that left so many seconds ago, to the right and up.
vec2 way(float age, float speed) {
  float rise = 1.5 * pow(age, 0.75) / (1.0 + 0.16 * speed);
  // The eddies that carry it are carried along themselves.
  float at = (uPuffed - gone) / 7.0 + each * 50.0;
  vec2 stray = vec2(noise(vec2(at, 1.0)), noise(vec2(at, 5.0))) - 0.5;
  return vec2(uWind / 3.6 * age, rise) + stray * min(0.10 * gone, 3.5) * vec2(0.8, 0.6);
}

void main() {
  vec4 stack = uStacks[gl_InstanceID];
  float speed = length(uBreeze) / 3.6, pace = speed + 0.9;
  away = stack.y;
  each = hash(vec2(stack.x, stack.y));
  float share = float(gl_VertexID / 2) / float(${SMOKE_STEPS}), last = min(15.0, 75.0 / pace);
  float age = last * share * share;     // it turns the most just above the chimney
  side = float(gl_VertexID & 1) * 2.0 - 1.0;
  gone = age * pace;
  vec2 here = way(age, speed);
  float older = age + 0.05 + 0.02 * age;
  gone = older * pace;
  vec2 course = way(older, speed) - here;
  gone = age * pace;
  wide = 0.16 + 0.32 * here.y + 0.05 * gone;
  thick = 1.0 - exp(-stack.w * 1.1 / (wide * (1.0 + 0.30 * speed)));
  thick *= 1.0 - smoothstep(0.35, 1.0, share);
  course = normalize(course + vec2(0.0, 1e-3));
  vec3 p = stack.xyz + vec3(here.x, 0.0, here.y) + side * wide * vec3(-course.y, 0.0, course.x);
  up = p.z;
  vec2 t = vec2(0.5 + p.x / (2.0 * uTanHalf * p.y), uHorizon + p.z * PICTURE / (2.0 * uTanHalf * p.y));
  vec2 scale = pictureScale();
  gl_Position = vec4((t.x - 0.5) / scale.x * 2.0, t.y / scale.y * 2.0 - 1.0, 0.0, 1.0);
}`;

export const smokeFragment = `${common}${lighting}${air}
uniform float uPuffed;
in float side;
in float gone;
in float wide;
in float thick;
in float up;
flat in float away;
flat in float each;
out vec4 color;

void main() {
  vec2 scale = pictureScale();
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * scale.x, gl_FragCoord.y / uSize.y * scale.y);
  // Its billows stay with the smoke that carries them: small ones by the chimney, larger ones farther on.
  float at = uPuffed - gone;
  float small = noise(vec2(at * 1.9 + each * 90.0, side * 1.6 + 0.10 * gone)), large = noise(vec2(at * 0.55 + each * 40.0, side * 1.3 + 0.05 * gone + 7.0));
  float billow = mix(small, large, smoothstep(1.0, 9.0, gone));
  billow = mix(billow, noise(vec2(at * 1.1 + 31.0, side * 2.6 * max(wide, 0.6) + 0.2 * gone)), 0.35);
  float body = smoothstep(0.0, 0.75, 1.0 - side * side - 1.5 * (1.0 - billow) * abs(side));
  float alpha = thick * body * mix(0.45, 1.25, billow);
  // Hidden by what is nearer. The house below it is as far away as the smoke.
  vec3 data = textureLod(uData, t, 0.0).rgb;
  alpha *= 1.0 - (t.y < uShore ? 1.0 : data.b) * smoothstep(0.95, 0.90, metres(data.r / (t.y < uShore ? 1.0 : max(data.b, 0.004))) / away);
  if (alpha < 0.004) discard;
  float day = smoothstep(-8.0, 8.0, uSunAlt), dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  // Fine drops and soot, lit from all around, and through it where the Sun is behind; the upper side is the lighter.
  vec3 ahead = direction(0.0, uHeading);
  vec3 normal = normalize(vec3(0.0, 0.0, 0.7) - 0.5 * ahead + vec3(ahead.y, -ahead.x, 0.0) * 0.5 * side * sign(uWind + 0.01));
  vec3 lit = vec3(0.55, 0.57, 0.60) * mix(0.85, 1.12, billow) * illumination(normal, 0.35 + 0.5 * sunFacing(normal, 0.6), 1.0, 0.0, day, dusk);
  lit = veil(lit, t, away, uCameraZ + up, day, dusk);
  color = vec4(finish(precipitation(lit, 3, 4, day, vec3(0.0)), 1.0, day), 1.0) * min(alpha, 0.9);
}`;

// Drops that leap where a stream falls down a step or runs against a rock, or the sea against its rocks: thrown up in bursts, no two alike, and back
// in the water as soon as gravity will have them. A few are lobes of water that are
// torn as they rise, and one is a puff of the finest spray.
export const MOST_SPLASHES = 48, DROPS = 48;

export const splashVertex = `${common}
uniform vec3 uPlaces[${MOST_SPLASHES}];    // metres to the right, ahead and up from the camera
uniform vec2 uLeaps[${MOST_SPLASHES}];     // how high they leap, and half the width of the place, in metres
out vec2 inside;
out float alpha;
flat out float away, torn;

vec2 seen(vec3 p) {
  return vec2(p.x, p.z) / p.y;
}

void main() {
  int place = gl_InstanceID / ${DROPS}, drop = gl_InstanceID % ${DROPS};
  vec3 foot = uPlaces[place];
  vec2 leap = uLeaps[place];
  bool sea = uSea.x > 0.0, puff = drop == 0, lobe = drop > 0 && drop < (sea ? 30 : 10);
  // The sea throws them up as a wave arrives, as its surf is timed, the higher the more it swells.
  float surge = smoothstep(0.05, 0.75, uSea.x * uSea.z), big = sea ? max(1.0, 3.0 * leap.x) : 1.0;
  if (sea) leap.x *= 0.15 + 2.8 * surge;
  // Three bursts at a time, each in its own time.
  float group = float(drop % 3), lasts = puff ? 1.4 : 0.55 + 0.25 * hash(foot.xy + group), turn = uTime / lasts + 9.0 * hash(foot.yx + group);
  float every = lasts;
  if (sea) {
    every = 6.0;
    lasts = puff ? 2.4 : 1.6;
    turn = uTime / every + 1.6 * noise(foot.xy / 24.0) + 0.5 * noise(foot.xy / 6.0) - 0.03 * group;
  }
  vec2 now = vec2(floor(turn), float(place) * 3.0 + group), own = now * 1.37 + float(drop) * vec2(0.73, 2.11);
  float force = hash(now), age = fract(turn) * every - 0.12 * hash(own + 3.0);
  // A good many small ones, few that leap.
  float up = sqrt(19.6 * leap.x * (0.3 + 1.9 * force * force) * (0.15 + 0.85 * hash(own + 5.0))) * (lobe ? 0.7 : 1.0);
  vec3 speed = vec3((hash(own + 7.0) - 0.5) * 0.9 * up, -0.45 * up * hash(own + 11.0), up);
  // A burst comes from one spot, not from all along the place.
  float spot = (hash(now + 29.0) * 2.0 - 1.0) * leap.y;
  vec3 p = foot + vec3(mix(spot, (hash(own + 13.0) * 2.0 - 1.0) * leap.y, 0.35), 0.2 * (hash(own + 17.0) - 0.5), 0.0);
  float radius = lobe ? mix(0.025, 0.060, hash(own + 19.0)) * (0.6 + 1.2 * age) : mix(0.006, 0.020, pow(hash(own + 19.0), 3.0));
  alpha = lobe ? (sea ? 0.95 : 0.75) * smoothstep(lasts, 0.4 * lasts, age) : 0.9;
  torn = lobe ? 40.0 * hash(own + 23.0) + 1.0 : 0.0;
  // Off a big rock far away not drops are seen but whole heads of water.
  radius *= sea && lobe ? 2.2 * big : big;
  if (puff) {
    p += vec3(0.25 * uWind / 3.6 * age, 0.0, 0.10 + 0.25 * age);
    speed = vec3(0.0, 0.0, 0.01);
    radius = (0.12 + 0.25 * age) * big * (sea ? 1.6 : 1.0);
    alpha = (sea ? 0.35 * surge : 0.9 * min(leap.x, 0.25)) * sin(3.14 * clamp(age / (lasts - 0.1), 0.0, 1.0));
  } else {
    p += speed * age - vec3(0.0, 0.0, 4.9 * age * age);
    speed.z -= 9.8 * age;
  }
  away = length(p);
  // Drawn out by its way while the shutter of the eye is open.
  float pixel = 2.0 * uTanHalf * pictureScale().x / uSize.x * p.y;
  vec2 mid = seen(p), course = seen(p + speed * 0.036) - mid;
  float reach = length(course) * p.y;
  course = reach > 1e-5 ? course * p.y / reach : vec2(0.0, 1.0);
  float shown = max(radius, 0.75 * pixel);
  alpha *= radius / shown * (puff ? 1.0 : (radius + shown) / (radius + shown + 0.5 * reach));
  if (age < 0.0 || age > lasts || p.z < foot.z - 0.02) alpha = 0.0;
  inside = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 at = mid + (course * inside.y * (shown + 0.5 * reach) + vec2(course.y, -course.x) * inside.x * shown) / p.y;
  vec2 t = vec2(0.5 + at.x / (2.0 * uTanHalf), uHorizon + at.y * PICTURE / (2.0 * uTanHalf)), scale = pictureScale();
  gl_Position = alpha > 0.0 ? vec4((t.x - 0.5) / scale.x * 2.0, t.y / scale.y * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;

export const splashFragment = `${common}${lighting}${air}
in vec2 inside;
in float alpha;
flat in float away, torn;
out vec4 color;

void main() {
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * pictureScale().x, gl_FragCoord.y / uSize.y * pictureScale().y);
  vec3 data = textureLod(uData, t, 0.0).rgb;
  // Behind the rock that threw it up nothing is seen of it. So close by the distances are up to half a metre coarse.
  float much = alpha * smoothstep(1.0, 0.1, dot(inside, inside)) * (1.0 - data.b * smoothstep(0.2, 0.55, away - metres(data.r / max(data.b, 0.004))));
  if (torn > 0.0) much *= smoothstep(0.34, 0.74, noise(inside * vec2(2.6, 1.7) + torn * 7.0));
  if (much < 0.004) discard;
  float day = smoothstep(-8.0, 8.0, uSunAlt), dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));
  vec3 lit = vec3(0.72, 0.76, 0.76) * illumination(vec3(0.0, 0.0, 1.0), 0.35 * sunFacing(vec3(0.0, 0.0, 1.0), 0.6), 0.75, 0.0, day, dusk);
  color = vec4(finish(precipitation(lit, 3, 4, day, vec3(0.0)), 1.0, day), 1.0) * much;
}`;

// The lamp of a lighthouse: two beams that go round once in eight seconds, seen where the air has something to show
// them, the lantern itself, and all of it on the water. Added to the picture.
export const lampFragment = `${common}${lighting}${air}
uniform vec3 uLamp;       // metres to the right, ahead and up from the camera
out vec4 color;

// The light a beam that leaves the lamp that way sends along the view ray d, as far as limit; soft: by how much waves blur it.
float shaft(vec3 d, vec3 lamp, vec3 way, float limit, float soft, float clear) {
  float a = dot(d, way), square = max(1.0 - a * a, 0.0004), dl = dot(d, lamp), wl = dot(way, lamp);
  float out_ = max((a * dl - wl) / square, 0.0);       // metres along the beam and along the ray where they pass closest
  float s = clamp(dl + out_ * a, 0.0, limit);
  float gap = length(d * s - lamp - way * out_), wide = 0.9 + 0.022 * out_ + soft;
  // Fog scatters mostly onwards, so the beam is brightest when it comes towards the camera.
  float glow = 0.30 + 0.9 * pow(max(-a, 0.0), 3.0);
  return exp(-gap * gap / (wide * wide)) / wide * min(1.0 / sqrt(square), 6.0) * glow * exp(-(out_ + 0.6 * s) / clear) * smoothstep(limit, 0.93 * limit, s);
}

void main() {
  vec2 scale = pictureScale();
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * scale.x, gl_FragCoord.y / uSize.y * scale.y);
  vec3 r = ray(t), d = normalize(r), data = texture(uData, t).rgb;
  float under = t.y < uShore ? 1.0 - data.b : 0.0;
  float day = smoothstep(-8.0, 8.0, uSunAlt), murk = clamp(uFog + 0.45 * uRain + 0.45 * uSnow, 0.0, 1.0);
  float clear = mix(1500.0, 110.0, sqrt(murk)), dense = mix(0.24, 1.5, murk);
  float turn = 6.2831853 * uTime / 8.0;
  vec3 way = vec3(sin(turn), cos(turn), 0.0);
  float limit = data.b > 0.5 ? metres(data.r / (t.y < uShore ? 1.0 : data.b)) : under > 0.5 ? (uCameraZ - uLake) / max(-d.z, 1e-4) : 1e5;
  float beams = shaft(d, uLamp, way, limit, 0.0, clear) + shaft(d, uLamp, -way, limit, 0.0, clear);

  // The lantern, and the flash when a beam sweeps over the camera.
  float away = length(uLamp), reaches = exp(-away / (3.0 * clear));
  float flash = pow(abs(dot(way.xy, uLamp.xy)) / length(uLamp.xy), 300.0);
  float gap = length(cross(d, uLamp));
  float lantern = 1.6 * exp(-gap * gap / 0.9) + (0.30 + 1.6 * flash) / (1.0 + gap * gap / (1.5 + 5.0 * flash + 40.0 * murk)) * exp(-gap / (6.0 + 14.0 * flash + 20.0 * murk));

  float water = 0.0;
  if (under > 0.0) {
    vec2 place = r.xy * (uCameraZ - uLake) / max(-r.z, 0.004);
    float down = -d.z, crest;
    vec4 wind = swells(place, 2.0 * uTanHalf * scale.x / uSize.x * length(place) / down, crest);
    float fresnel = 0.02 + 0.98 * pow(1.0 - min(down + 0.9 * wind.z * (1.0 + 4.0 * wind.x), 1.0), 5.0);
    // The mirror image of the beams, where no land is mirrored instead.
    vec3 below = vec3(uLamp.xy, -uLamp.z - 2.0 * (uCameraZ - uLake));
    float open = 1.0 - texture(uData, vec2(t.x, 2.0 * uHorizon - t.y)).b, soft = 1.0 + 60.0 * wind.z;
    water = fresnel * open * (shaft(d, below, way, 1e5, soft, clear) + shaft(d, below, -way, 1e5, soft, clear)) * soft * dense * 0.5;
    // The path of light on the waves below the lamp, which each beam lights up as it passes.
    vec3 lit = uLamp - vec3(place, uLake - uCameraZ);
    vec3 halfway = normalize(normalize(lit) - d);
    // The swell draws it out towards the camera.
    vec2 needed = halfway.xy / halfway.z * vec2(1.0, 0.45) / (0.045 + 0.6 * wind.z);
    float path = 1.0 / pow(1.0 + dot(needed, needed), 2.0);
    float passes = pow(abs(dot(way.xy, lit.xy)) / length(lit.xy), 60.0);
    water += path * (1.0 + 2.4 * passes) * 3.0 * pow(clamp(0.6 + 1.6 * wind.x, 0.0, 1.3), 3.0) * exp(-length(lit) / (3.0 * clear)) * (0.3 + 2.0 * fresnel) * 2.0;
  }
  // By day it is lit in fog and storms only, and hardly seen.
  float lit = mix(1.0, 0.22 * max(uFog, uStorm), day);
  vec3 sum = vec3(1.0, 0.90, 0.70) * (beams * dense * 2.2 + lantern * reaches + water * under) * lit;
  if (max(sum.r, sum.b) < 0.003) discard;
  color = vec4(1.0 - exp(-sum) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

// The boats of Lake Bled, see boats.js. Each is a few solids that the eye's ray is tried against, and again upside down
// for their mirror images; behind a moving one lies its wake.
export const boatVertex = `${common}
uniform vec4 uBoats[4];     // metres to the right and ahead of the camera, and where the bow points
uniform vec4 uCrews[4];     // stroke of the oar, way through the water, how much it shows, which one
flat out vec4 boat;
flat out vec4 crew;

void main() {
  boat = uBoats[gl_InstanceID];
  crew = uCrews[gl_InstanceID];
  float height = uCameraZ - uLake;
  vec2 f = boat.zw, low = vec2(1e3), high = vec2(-1e3);
  // Around the boat, its image and, while it moves, its wake.
  for (int i = 0; i < 8; i++) {
    float along = (i & 1) == 0 ? -6.0 - 26.0 * crew.y : 6.0, side = (i & 2) == 0 ? -1.0 : 1.0;
    float up = (i & 4) == 0 ? -4.0 : 3.5;
    vec2 p = boat.xy + along * f + side * (3.0 + 8.0 * crew.y * step(along, 0.0)) * vec2(-f.y, f.x);
    vec2 t = vec2(0.5 + p.x / (2.0 * uTanHalf * p.y), uHorizon + (up - height) * PICTURE / (2.0 * uTanHalf * p.y));
    low = min(low, t);
    high = max(high, t);
  }
  vec2 t = mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  vec2 scale = pictureScale();
  gl_Position = vec4((t.x - 0.5) / scale.x * 2.0, t.y / scale.y * 2.0 - 1.0, 0.0, 1.0);
}`;

export const boatFragment = `${common}${lighting}${air}
flat in vec4 boat;
flat in vec4 crew;
out vec4 color;

// What the ray hits first, in the boat's own metres: ahead, to the left, up from the water.
float nearest;
vec3 normal, albedo;

// A solid bounded by planes: n.p <= d. The ray from o along r.
#define CUT(n, d) { float into = dot(n, r), off = d - dot(n, o); \
  if (abs(into) < 1e-6) { if (off < 0.0) leave = -1.0; } \
  else if (into < 0.0) { if (off / into > enter) { enter = off / into; face = n; } } \
  else leave = min(leave, off / into); }

void box(vec3 o, vec3 r, vec3 from, vec3 to, vec3 paint) {
  float enter = 0.0, leave = 1e5;
  vec3 face = vec3(0.0, 0.0, 1.0);
  CUT(vec3(1, 0, 0), to.x) CUT(vec3(-1, 0, 0), -from.x)
  CUT(vec3(0, 1, 0), to.y) CUT(vec3(0, -1, 0), -from.y)
  CUT(vec3(0, 0, 1), to.z) CUT(vec3(0, 0, -1), -from.z)
  if (enter < leave && enter < nearest) { nearest = enter; normal = face; albedo = paint; }
}

// Pointed at both ends, its sides leaning out and its ends rising.
void hull(vec3 o, vec3 r) {
  float enter = 0.0, leave = 1e5;
  vec3 face = vec3(0.0, 0.0, 1.0);
  CUT(vec3(0, 0, 1), 0.85) CUT(vec3(0, 0, -1), 0.0)
  CUT(vec3(0, 1, -0.35), 0.9) CUT(vec3(0, -1, -0.35), 0.9)
  CUT(vec3(0.42, 1, 0), 2.0) CUT(vec3(0.42, -1, 0), 2.0) CUT(vec3(-0.42, 1, 0), 2.0) CUT(vec3(-0.42, -1, 0), 2.0)
  CUT(vec3(0.6, 0, -1), 2.4) CUT(vec3(-0.6, 0, -1), 2.4)
  if (enter < leave && enter < nearest) {
    nearest = enter;
    normal = normalize(face);
    float z = o.z + enter * r.z;
    // A light rail above dark planks.
    albedo = z > 0.66 ? vec3(0.55, 0.38, 0.20) : vec3(0.23, 0.13, 0.07);
    if (normal.z > 0.9) albedo = vec3(0.30, 0.21, 0.12);
  }
}

void solids(vec3 o, vec3 r) {
  nearest = 1e5;
  hull(o, r);
  int which = int(crew.w);
  vec3 cloth = which == 0 ? vec3(0.72, 0.10, 0.08) : which == 1 ? vec3(0.10, 0.36, 0.22) : which == 2 ? vec3(0.86, 0.62, 0.10) : vec3(0.12, 0.24, 0.55);
  // The awning, striped, on four posts.
  vec3 was = albedo;
  float before = nearest;
  box(o, r, vec3(-1.5, -1.05, 2.15), vec3(1.9, 1.05, 2.4), cloth);
  if (nearest < before && step(0.5, fract((o.x + nearest * r.x) * 1.4)) > 0.5) albedo = mix(cloth, vec3(0.85, 0.83, 0.76), 0.75);
  for (int i = 0; i < 4; i++) {
    vec2 at = vec2((i & 1) == 0 ? -1.4 : 1.8, (i & 2) == 0 ? -0.95 : 0.95);
    box(o, r, vec3(at - 0.07, 0.8), vec3(at + 0.07, 2.15), vec3(0.20, 0.12, 0.07));
  }
  // Passengers on the benches.
  for (int i = 0; i < 6; i++) {
    float x = -1.0 + 1.1 * float(i / 2), y = (i & 1) == 0 ? -0.45 : 0.45;
    float k = hash(vec2(float(i), crew.w + 3.0));
    box(o, r, vec3(x - 0.22, y - 0.25, 0.8), vec3(x + 0.22, y + 0.25, 1.45), k < 0.33 ? vec3(0.08, 0.14, 0.30) : k < 0.66 ? vec3(0.45, 0.12, 0.10) : vec3(0.62, 0.62, 0.58));
    box(o, r, vec3(x - 0.15, y - 0.15, 1.48), vec3(x + 0.15, y + 0.15, 1.8), vec3(0.50, 0.33, 0.24));
  }
  // The oarsman leans into every stroke.
  float lean = 0.28 * sin(6.2832 * crew.x) * step(0.05, crew.y);
  box(o, r, vec3(-3.2, -0.2, 0.7), vec3(-2.85, 0.2, 1.55), vec3(0.05, 0.06, 0.08));
  box(o, r, vec3(-3.25 + lean, -0.3, 1.55), vec3(-2.8 + lean, 0.3, 2.35), vec3(0.78, 0.78, 0.74));
  box(o, r, vec3(-3.15 + 1.3 * lean, -0.17, 2.38), vec3(-2.85 + 1.3 * lean, 0.17, 2.72), vec3(0.50, 0.33, 0.24));
}

// How near the ray passes the oars, two for the one who rows.
float oars(vec3 o, vec3 r) {
  float swing = 0.9 * cos(6.2832 * crew.x) * step(0.05, crew.y);
  float least = 1e3;
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    vec3 a = vec3(-2.85, 0.15 * side, 1.9), b = vec3(-3.6 + swing, 2.7 * side, 0.02);
    vec3 u = b - a, w = a - o;
    float uu = dot(u, u), ur = dot(u, r), rr = dot(r, r);
    float s = clamp((ur * dot(r, w) - rr * dot(u, w)) / (uu * rr - ur * ur), 0.0, 1.0);
    vec3 p = a + s * u - o;
    least = min(least, length(p - r * dot(p, r) / rr));
  }
  return least;
}

void main() {
  vec2 scale = pictureScale();
  vec2 step_ = vec2(scale.x, scale.y) / uSize;
  vec2 t = vec2(0.5 + (gl_FragCoord.x / uSize.x - 0.5) * scale.x, gl_FragCoord.y / uSize.y * scale.y);
  float height = uCameraZ - uLake, away = boat.y;
  // Hidden by what is nearer.
  vec3 data = textureLod(uData, t, 0.0).rgb;
  float seen = 1.0 - (t.y < uShore ? 1.0 : data.b) * smoothstep(0.93, 0.87, metres(data.r / (t.y < uShore ? 1.0 : max(data.b, 0.004))) / away);
  seen *= crew.z;
  if (seen < 0.004) discard;

  vec2 f = boat.zw, l = vec2(-f.y, f.x);
  vec3 o = vec3(-dot(boat.xy, f), -dot(boat.xy, l), height);
  float day = smoothstep(-8.0, 8.0, uSunAlt), dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));

  // Four rays a pixel, or the thin parts would flicker.
  vec3 sum = vec3(0.0);
  float covered = 0.0;
  for (int i = 0; i < 4; i++) {
    vec3 d = ray(t + (vec2(i & 1, i >> 1) * 0.5 - 0.25) * step_);
    vec3 r = vec3(dot(d.xy, f), dot(d.xy, l), d.z);
    solids(o, r);
    float wide = 0.6 * away * uTanHalf * step_.x;
    if (oars(o, r) < max(0.06, 0.4 * wide)) { normal = vec3(0.0, 0.0, 1.0); albedo = vec3(0.42, 0.28, 0.14); nearest = 1.0; }
    float shade = 1.0;
    if (nearest > 9e4 && d.z < 0.0) {
      // Its image in the water, broken by the ripples.
      vec2 at = d.xy * (height / -d.z);
      float ripple = noise(vec2(at.x * 0.6, at.y * 0.25 - uTime * 0.7)) - 0.5;
      solids(vec3(o.xy, -height), vec3(r.xy, -r.z * (1.0 + 0.05 * ripple)));
      shade = 0.38;
    }
    if (nearest < 9e4) {
      vec3 n = vec3(normal.x * f + normal.y * l, normal.z);
      vec3 lit = albedo * illumination(n, sunFacing(n, 0.0), 0.75, 0.0, day, dusk);
      if (shade < 1.0) lit = lit * 0.6 + uWater * 0.3 * day;
      sum += lit * shade;
      covered += shade;
    } else if (d.z < 0.0) {
      // The wake: two lines that open behind it, and smooth water between them.
      vec3 hit = o + r * (height / -r.z);
      float behind = -hit.x - 3.0;
      float arm = abs(abs(hit.y) - 0.7 - 0.28 * behind);
      float line = smoothstep(0.75 + 0.03 * behind, 0.0, arm) * smoothstep(-0.5, 2.0, behind) * smoothstep(26.0, 4.0, behind);
      line *= crew.y * (0.6 + 0.8 * noise(vec2(behind * 0.9 + uTime, hit.y)));
      // The dark line where the hull meets the water.
      float under = smoothstep(1.4, 0.7, length(vec2(max(abs(hit.x) - 3.2, 0.0), hit.y))) * 0.35;
      float a = max(0.30 * clamp(line, 0.0, 1.0), under);
      sum += mix(vec3(0.0), horizonColor(day, dusk) * 0.9, step(under, 0.30 * line)) * a;
      covered += a;
    }
  }
  float alpha = 0.25 * covered * seen;
  if (alpha < 0.004) discard;
  vec3 lit = veil(sum / covered, t, away, uLake + 1.0, day, dusk);
  color = vec4(finish(precipitation(lit, 3, 4, day, vec3(0.0)), 1.0, day), 1.0) * alpha;
}`;
