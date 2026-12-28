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
uniform float uFog;
uniform float uRain;
uniform float uSnow;
uniform float uStorm;
uniform float uWind;      // km/h across the picture, positive to the right
uniform float uDrift;     // how far the clouds have moved

// Effects the user can switch off, 0 or 1.
uniform float uReflections;
uniform float uPrecipitation;
uniform float uMist;
uniform float uLightning;
uniform float uBirds;
uniform float uSway;         // only the trees in front move

// Season, see seasons.js.
uniform vec3 uSeason;     // spring, autumn, winter, 0..1
uniform float uSnowLine;  // metres above sea level
uniform float uGround;    // snow lying at the place of the weather report, 0..1

// The prerendered mountains, see scene/build.py.
uniform sampler2D uNormal;
uniform sampler2D uData;
uniform sampler2D uShadow;
uniform float uTanHalf;   // tangent of half the horizontal field of view
uniform vec4 uWater;      // colour of the lake by day and how much it mirrors at least
uniform float uHorizon;   // height of the horizon in the pictures, 0..1
uniform float uCameraZ;   // metres above sea level

const float PICTURE = 1.6;    // width / height of the pictures
const float FAR = 25000.0;

// Integer hash: no visible repetition at large coordinates. Arguments are whole numbers or lattice corners.
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 2654435761u;
  n ^= n >> 16u;
  n *= 2246822519u;
  return float(n >> 8u) / 16777216.0;
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

// How much the sky is closed.
float overcast() {
  return smoothstep(0.55, 0.95, uCloud);
}

// Drifting clouds, more and lower the more of the sky they cover. x: coverage, y: shape; q is the place in the noise.
vec2 clouds(vec2 uv, out vec2 q) {
  float lift = 0.55 / (0.22 + max(uv.y - uHorizon, 0.0));
  q = vec2((uv.x - 0.5) * uSize.x / uSize.y * (0.7 + 0.4 * lift) - uDrift, lift * 5.5);
  q += 0.35 * fbm(q * 1.7 + 9.0);
  float shape = fbm(q);
  float from = mix(0.72, 0.24, uCloud);
  float cloud = smoothstep(from, from + 0.3, shape);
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
  return mix(vec3(0.050, 0.060, 0.085), vec3(0.58, 0.62, 0.68), day) * (1.0 - 0.3 * uRain - 0.15 * uStorm);
}

// A short single flash every few seconds of a thunderstorm, never a flicker.
float lightning() {
  float slot = floor(uTime / 7.0);
  float chance = hash(vec2(slot, 3.0));
  float since = uTime - slot * 7.0 - chance * 5.0;
  return uLightning * uStorm * step(0.45, chance) * step(0.0, since) * exp(-since * 7.0);
}

vec3 horizonColor(float day, float dusk) {
  vec3 horizon = mix(vec3(0.085, 0.135, 0.240), vec3(0.62, 0.77, 0.92), day);
  horizon = mix(horizon, vec3(0.98, 0.49, 0.26), dusk * 0.85 * (1.0 - overcast()));
  return mix(horizon, greyColor(day) * 1.1, max(overcast(), uFog));
}

// Light spreads inside snow, which softens the edge between light and shade.
float sunFacing(vec3 n, float snow) {
  return max((dot(n, direction(max(uSunAlt, 2.0), uSunAz)) + 0.35 * snow) / (1.0 + 0.35 * snow), 0.0);
}

vec3 sunColor() {
  return mix(vec3(1.25, 0.60, 0.32), vec3(1.15, 1.08, 0.95), smoothstep(0.0, 25.0, uSunAlt));
}

// All the light on a surface with the normal n: Sun, sky, Moon and lightning. sun: share of the sunlight that gets there.
vec3 illumination(vec3 n, float sun, float snow, float day, float dusk) {
  vec3 light = sunColor() * sun * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - 0.9 * overcast());
  vec3 ambient = mix(vec3(0.12, 0.17, 0.31), vec3(0.48, 0.56, 0.72), day);
  ambient = mix(ambient, vec3(0.42, 0.32, 0.38), dusk * 0.6);
  ambient = mix(ambient, vec3(dot(ambient, vec3(0.333))) * 1.15, overcast()) * (1.0 - 0.2 * uRain);
  vec3 fill = normalize(vec3(-direction(max(uSunAlt, 2.0), uSunAz).xy, 0.55));
  // Snow in the shade shows the blue of the sky.
  vec3 bounce = ambient * mix(vec3(1.0), vec3(0.91, 0.97, 1.09), snow * (1.0 - overcast()));
  light += bounce * (0.40 + 0.35 * n.z + 0.55 * max(dot(n, fill), 0.0));
  float moonUp = smoothstep(-2.0, 5.0, uMoonAlt);
  light += vec3(0.16, 0.22, 0.36) * moonUp * uMoonLit * (1.0 - day) * (1.0 - 0.85 * overcast()) * max(dot(n, direction(max(uMoonAlt, 5.0), uMoonAz)), 0.0);
  return light + lightning() * 1.2 * (0.4 + 0.6 * n.z);
}

// Falling streaks in up to three depths, the nearest first. p is in screen heights.
float rainfall(vec2 p, int depths) {
  float sum = 0.0;
  for (int i = 0; i < depths; i++) {
    float s = 1.0 + float(i) * 0.6;
    vec2 g = vec2((p.x - p.y * uWind * 0.008) * 70.0 * s, p.y * 9.0 * s);
    g.y += uTime * 16.0 + hash(vec2(floor(g.x), float(i))) * 7.0;
    vec2 f = fract(g);
    float drop = step(1.0 - 0.3 * uRain, hash(floor(g) + float(i) * 31.0));
    sum += drop * smoothstep(0.16, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.3, f.y) * smoothstep(1.0, 0.4, f.y) / s;
  }
  return sum;
}

// Flakes in up to five depths, from a few large ones out of focus to many small ones. p is in screen heights.
float snowfall(vec2 p, int depths) {
  float sum = 0.0;
  for (int i = 0; i < depths; i++) {
    float f = float(i);
    float s = 9.0 * pow(1.75, f);
    // The near ones fall faster across the picture; all of them wander with the gusts.
    vec2 g = p * s + vec2(-uTime * uWind * 0.05 + 0.4 * sin(uTime * 0.35 + p.y * 3.0 + f * 2.0), uTime * (1.5 + 0.25 * f)) + f * 17.3;
    vec2 cell = floor(g);
    float h = hash(cell + f * 13.0);
    if (h < 1.0 - uSnow * (0.22 + 0.11 * f)) continue;
    float k = hash(cell + 71.0);
    float size = (0.05 + 0.08 * k * k) * (1.0 + 0.15 * f);
    vec2 centre = 0.27 + 0.46 * fract(vec2(k, h) * 97.0) + vec2(0.06 * sin(uTime * (0.6 + 0.6 * k) + h * 400.0), 0.0);
    vec2 d = g - cell - centre;
    d.y *= 0.85;
    // Out of focus they are larger and fainter.
    float soft = 1.0 - smoothstep(size * mix(0.1, 0.55, min(f / 2.0, 1.0)), size, length(d));
    sum += soft * min(0.45 + 0.25 * f, 0.95 - 0.13 * max(f - 2.0, 0.0));
  }
  return sum;
}

// The look of an HDR photograph: open shadows, richer contrast and colour. At night only the land gets it,
// as in a long exposure; the sky keeps its real darkness.
vec3 grade(vec3 col, float land, float day) {
  float l = max(dot(col, vec3(0.25, 0.65, 0.10)), 1e-4);
  float open = l * (1.0 + mix(1.5, 1.1, day) * land * exp(-6.0 * l)) * (1.0 + 0.05 * day);
  float s = min(open, 1.0);
  open += 0.9 * day * s * (1.0 - s) * (s - 0.62);   // contrast, around the tone of snow in the shade
  col *= open / l;
  // Pale colours gain more than those already strong; none under a grey sky, and in the dark little colour is left.
  float strong = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  return max(mix(vec3(open), col, mix(1.0 - 0.45 * land, 1.0 + 0.35 * (1.0 - min(strong * 1.6, 1.0)) * (1.0 - overcast()), day)), 0.0);
}

// Rain and snow in front of something, in as many depths as there is room for before it.
vec3 precipitation(vec3 col, int streaks, int flakes, float day) {
  vec2 p = gl_FragCoord.xy / uSize.y;
  if (uPrecipitation * uRain > 0.0) col = mix(col, mix(vec3(0.25, 0.30, 0.40), vec3(0.80, 0.84, 0.90), day), min(rainfall(p, streaks), 1.0) * 0.4);
  if (uPrecipitation * uSnow > 0.0) col = mix(col, mix(vec3(0.45, 0.50, 0.62), vec3(0.97, 0.98, 1.0), day), min(snowfall(p, flakes), 1.0) * 0.85);
  return col;
}

vec3 finish(vec3 col, float land, float day) {
  col = grade(col, land, day);
  // Highlights roll off instead of clipping, and a little noise hides the banding of smooth gradients.
  vec3 over = max(col - 0.70, 0.0);
  col = min(col, 0.70) + 0.30 * (1.0 - exp(-over / 0.42));
  return col + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 91.0) - 1.0) / 255.0;
}
`;

export const fragment = `${common}${lighting}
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

vec3 skyAt(vec2 uv, float day, float dusk) {
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  vec3 zenith = mix(vec3(0.020, 0.038, 0.095), vec3(0.16, 0.39, 0.74), day);
  vec3 sky = mix(horizonColor(day, dusk), zenith, pow(clamp((uv.y - 0.3) / 0.7, 0.0, 1.0), 0.6));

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

  // Moon: a sphere lit from the direction of the Sun.
  vec2 moon = vec2(uMoon.x * aspect, uMoon.y);
  vec2 md = (p - moon) / 0.019;
  float r2 = dot(md, md);
  float moonUp = smoothstep(-2.0, 2.0, uMoonAlt);
  if (r2 < 1.0 && moonUp > 0.0) {
    vec3 n = vec3(md, sqrt(1.0 - r2));
    float phase = acos(clamp(2.0 * uMoonLit - 1.0, -1.0, 1.0));
    vec2 toSun = normalize(sun - moon + vec2(1e-4, 0.0));
    float lit = smoothstep(-0.05, 0.15, dot(n, vec3(toSun * sin(phase), cos(phase))));
    float maria = 0.75 + 0.35 * fbm(md * 2.3 + 4.0);
    vec3 face = vec3(0.92, 0.93, 0.90) * maria;
    float alpha = moonUp * smoothstep(1.0, 0.85, r2) * (1.0 - 0.95 * overcast());
    sky = mix(sky, mix(sky + face * 0.04, face, lit), alpha * mix(1.0, 0.75, day));
  }
  sky += vec3(0.35, 0.42, 0.55) * moonUp * uMoonLit * (1.0 - day) * 0.18 * exp(-distance(p, moon) * 9.0);

  // Clouds, then a closed grey layer.
  vec2 q;
  vec2 found = clouds(uv, q);
  float cloud = found.x, shape = found.y;
  float thick = fbm(q + vec2(normalize(sun - p + 1e-4).x, -normalize(sun - p + 1e-4).y) * 0.16);
  vec3 cloudColor = mix(vec3(0.07, 0.085, 0.13), vec3(0.97, 0.97, 0.99), day);
  cloudColor = mix(cloudColor, vec3(1.0, 0.60, 0.42), dusk * 0.7);
  float shade = clamp(0.5 + (shape - thick) * 5.0, 0.0, 1.0);
  cloudColor = mix(cloudColor * vec3(0.56, 0.63, 0.76), cloudColor * 1.08, shade);
  cloudColor = mix(cloudColor, greyColor(day), overcast());
  sky = mix(sky, cloudColor, cloud * mix(0.8, 0.95, uCloud));
  float disc = sunUp * smoothstep(0.022, 0.012, ds) * (1.0 - cloud) * (1.0 - overcast()) * (1.0 - 0.7 * uFog);
  sky = mix(sky, sunColor * 2.4, disc);
  sky = mix(sky, greyColor(day) * (0.75 + 0.5 * shape), overcast() * 0.95);
  sky = mix(sky, horizonColor(day, dusk), uFog * (1.0 - 0.5 * smoothstep(0.4, 1.0, uv.y)));
  return sky + lightning() * vec3(0.45, 0.50, 0.65) * (0.3 + shape);
}

// The view ray through a point of the pictures: x right, y ahead, z up.
vec3 ray(vec2 t) {
  return vec3((t.x - 0.5) * 2.0 * uTanHalf, 1.0, (t.y - uHorizon) * 2.0 * uTanHalf / PICTURE);
}

float metres(float encoded) {
  return 10.0 * exp(encoded * log(FAR / 10.0));
}

// Spruce tops in a jittered grid, one cell each. x: the tone of the tree, y: light on its flank -1..1,
// z: 1 inside the crown, 0 in the gap beside it.
vec3 crown(vec2 p, float sunSide) {
  vec3 found = vec3(0.3, 0.0, 0.0);
  float base = -1e9;
  for (int i = -1; i <= 1; i++) {
    for (int j = 0; j <= 1; j++) {
      vec2 cell = floor(p) + vec2(i, -j);
      vec2 d = p - cell - vec2(0.2 + 0.6 * hash(cell + 3.0), 0.5 * hash(cell + 7.0));
      // A cone with ragged tiers of branches. Outside its box the hashes for shading are not needed.
      if (d.y <= 0.0 || abs(d.x) >= 0.62 || -(cell.y) <= base) continue;
      float half_ = 0.62 * clamp(1.0 - d.y / 1.7, 0.0, 1.0) * (0.75 + 0.25 * fract(-d.y * 3.0));
      // The lower tree stands in front.
      if (abs(d.x) < half_) {
        base = -cell.y;
        found = vec3(hash(cell + 13.0), clamp(d.x / half_ * sunSide, -1.0, 1.0), 1.0 - 0.45 * smoothstep(0.9, 0.0, d.y));
      }
    }
  }
  return found;
}

// The lit land at a point of the pictures; coverage goes to alpha.
vec4 land(vec2 t, vec2 dx, vec2 dy, float day, float dusk) {
  vec3 data = textureGrad(uData, t, dx, dy).rgb;
  float coverage = data.b;
  if (coverage < 0.004) return vec4(0.0);
  float away = metres(data.r / coverage);
  float material = data.g / coverage;
  vec3 n = textureGrad(uNormal, t, dx, dy).rgb / coverage * 2.0 - 1.0;
  // The normal of a tree is short and holds its tone, see materials() in scene/build.py.
  float extent = length(n);
  float isTree = 1.0 - smoothstep(0.84, 0.94, extent);
  // In between are the edges, which must not shine.
  float tone = clamp((extent - 0.3) / 0.45, 0.0, 1.0) * (1.0 - 0.65 * smoothstep(0.68, 0.82, extent));
  n = normalize(n);
  vec3 shadows = textureGrad(uShadow, t, dx, dy).rgb / coverage;

  vec3 view = normalize(ray(t));
  float height = uCameraZ + away * view.z;
  vec2 ground = vec2(t.x * 900.0, t.y * 560.0);
  float grain = noise(ground * 0.6) * 0.5 + noise(ground * 0.15) * 0.5;

  // Rock, meadow, forest floor, trees.
  vec3 rock = mix(vec3(0.36, 0.345, 0.33), vec3(0.52, 0.50, 0.465), grain);
  float spring = uSeason.x, autumn = uSeason.y, winter = uSeason.z;
  float summer = 1.0 - spring - autumn - winter;
  float patches = 0.3 + 0.4 * smoothstep(0.2, 0.8, fbm(ground * vec2(0.05, 0.14))) + 0.2 * (grain - 0.5);
  vec3 meadow = summer * mix(vec3(0.16, 0.27, 0.07), vec3(0.36, 0.44, 0.15), patches)
    + spring * mix(vec3(0.17, 0.33, 0.07), vec3(0.42, 0.54, 0.15), patches)
    + autumn * mix(vec3(0.27, 0.20, 0.07), vec3(0.52, 0.40, 0.13), patches)
    + winter * mix(vec3(0.21, 0.18, 0.11), vec3(0.37, 0.32, 0.20), patches);
  vec3 albedo = mix(rock, meadow, smoothstep(0.02, 0.19, material));
  albedo = mix(albedo, vec3(0.09, 0.17, 0.09), smoothstep(0.22, 0.39, material));
  albedo = mix(albedo, vec3(0.075, 0.17, 0.095) * (0.7 + 0.6 * grain), smoothstep(0.42, 0.53, material) * isTree);

  // The pictures have real trees up to some distance; farther away the wooded ground is only drawn like trees.
  float grown = smoothstep(0.44, 0.54, material) * isTree;
  tone = mix(0.6, tone, smoothstep(0.50, 0.57, material));   // no dark rim where a tree meets the meadow
  float leafy = smoothstep(0.59, 0.63, material) * (1.0 - smoothstep(0.66, 0.70, material));
  float drawn = smoothstep(16500.0, 18000.0, away);
  // Larches turn in autumn.
  float larch = autumn * smoothstep(0.45, 0.65, fbm(ground * 0.05 + 31.0)) * smoothstep(0.22, 0.42, material) * (1.0 - grown);
  albedo = mix(albedo, vec3(0.42, 0.22, 0.03) * (0.7 + 0.6 * grain), larch);

  // Snow above the snow line of the season, and everywhere when it lies at the reported place. The pictures
  // carry small bumps meant for rock; snow evens them out, so it goes by the slope of the wider surroundings.
  float snow = 0.0, load = 0.0;
  vec3 broad = n;
  float line = mix(uSnowLine, 0.0, uGround);
  if (height > line - 1100.0) {
    float span = mix(10.0, 5.0, smoothstep(100.0, 1800.0, away));
    vec3 wide = textureGrad(uNormal, t, dx * span, dy * span).rgb / max(textureGrad(uData, t, dx * span, dy * span).b, 0.02);
    broad = normalize(mix(n, normalize(wide * 2.0 - 1.0), smoothstep(0.5, 0.9, coverage)));
    float drifts = fbm(ground * vec2(0.03, 0.07));
    // Lower down on the shaded north sides than on the sunny ones.
    load = smoothstep(line - 350.0, line + 350.0, height + (drifts - 0.5) * 700.0 + broad.y * 250.0 + (broad.z - 0.8) * 500.0);
    // Steep faces shed it, but it stays on their ledges.
    float hold = broad.z + max(1.1 * (n.z - broad.z), 0.5 * (n.z - broad.z)) + (drifts - 0.5) * 0.16 + (grain - 0.5) * 0.05;
    snow = load * smoothstep(0.50, 0.68, hold + 0.10 * smoothstep(0.03, 0.15, material));
    // Thin snow is patches with bare ground between them, not a veil.
    snow = smoothstep(0.25, 0.75, snow + 0.8 * (grain - 0.5) * (1.0 - snow));
  }
  // The forest hides what lies on the ground; its crowns catch some themselves, see below.
  float woods = max(grown, smoothstep(0.2, 0.4, material) * drawn);
  load *= max(winter, uGround) * woods * (1.0 - smoothstep(0.66, 0.74, material));
  snow *= 1.0 - woods;
  float close = 1.0 - smoothstep(150.0, 1400.0, away);
  if (snow * close > 0.0) {
    // The wind packs low ridges into it.
    vec2 q = ground * vec2(0.05, 0.22) + 1.5 * noise(ground * 0.03);
    float lean = noise(q + vec2(0.0, 0.35)) - noise(q - vec2(0.0, 0.35));
    broad = normalize(broad + vec3(0.25, -0.5, 0.0) * lean * close * 0.5);
  }
  n = normalize(mix(n, broad, (0.65 + 0.2 * close) * snow));
  vec3 bare = albedo;
  albedo = mix(albedo, vec3(0.92, 0.94, 0.97), max(snow, load * 0.3));

  // Texture of the forest: single tops with a light and a shaded flank and dark gaps, in stands of
  // different greens. A top is about 16 m, seen no smaller than a few pixels.
  float wooded = smoothstep(0.24, 0.4, material) * (1.0 - smoothstep(0.66, 0.74, material)) * max(grown, drawn);
  if (wooded > 0.0) {
    float tall = 16.0 / away / (2.0 * uTanHalf / PICTURE);     // height of a tree in the picture
    float pixel = dy.y;
    float size = max(tall, pixel * 9.0);
    vec3 tree = vec3(0.5, 0.0, tone);
    if (grown < 1.0) tree = mix(crown(t / vec2(size * 0.55 / PICTURE, size * 0.62), uSunAz < uHeading ? -1.0 : 1.0), tree, grown);
    float detail = wooded * smoothstep(pixel * 2.0, pixel * 8.0, tall + pixel * 4.0);
    float stand = 0.67 * noise(ground * vec2(0.02, 0.06) + 7.0) + 0.33 * noise(ground * vec2(0.05, 0.13));
    vec3 green = bare * mix(vec3(0.85, 0.98, 1.10), vec3(1.65, 1.42, 0.85), smoothstep(0.3, 0.72, stand));
    green *= (0.72 + 0.6 * tree.x) * (0.8 + 0.5 * tree.z) * (1.0 + 0.5 * tree.y * tree.z) * 1.1;
    // A nearby wood shows more of the dark between its branches.
    green *= mix(1.0, (0.55 + 3.0 * tone * tone) * mix(0.55, 1.0, smoothstep(200.0, 1800.0, away)), grown);
    // Leaves: fresh in spring, in mixed colours in autumn, bare twigs in winter.
    float turned = clamp(0.5 + 1.6 * (noise(ground * vec2(0.09, 0.2) + 19.0) - 0.5) + 0.8 * (grain - 0.5), 0.0, 1.0);
    vec3 leaves = summer * vec3(0.105, 0.215, 0.055) + spring * vec3(0.19, 0.33, 0.07) + winter * vec3(0.26, 0.235, 0.17)
      + autumn * mix(vec3(0.46, 0.35, 0.07), vec3(0.44, 0.20, 0.04), turned);
    green = mix(green, leaves * (0.55 + 2.3 * tone * tone) * (0.8 + 0.4 * stand), leafy);
    float needles = noise(t / (pixel * vec2(2.2, 1.5)));
    green *= 0.88 + 0.24 * needles;
    // Snow lies on the upper branches, more on some trees than on others.
    float laden = load * smoothstep(0.62, 1.15, tree.z + 0.15 * tree.y + 0.35 * (needles - 0.5) + 0.3 * (tree.x - 0.5));
    laden = mix(laden, load * smoothstep(0.22, 0.75, tone + 0.4 * (needles - 0.5)) * (1.0 - 0.45 * leafy), grown);
    green = mix(green, vec3(0.80, 0.84, 0.90) * (0.8 + 0.2 * tree.y), 0.7 * laden);
    albedo = mix(albedo, mix(green, albedo, snow), detail);
  }

  albedo *= 1.0 - 0.2 * uRain;   // wet ground is darker

  float baked = uSunAz < 180.0
    ? mix(shadows.r, shadows.g, smoothstep(105.0, 180.0, uSunAz))
    : mix(shadows.g, shadows.b, smoothstep(180.0, 255.0, uSunAz));
  float facing = sunFacing(n, snow);
  vec3 lit = albedo * illumination(n, facing * baked, max(snow, 0.5 * load), day, dusk);
  // Single crystals flash in the sun, close by only.
  float glint = snow * (1.0 - smoothstep(60.0, 500.0, away));
  if (glint > 0.0) lit += sunColor() * glint * facing * baked * smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast())
    * 0.5 * smoothstep(0.994, 1.0, hash(floor(t / (vec2(dx.x, dy.y) * 1.5))));

  // Haze with distance, and mist lying low in the mornings.
  float off = abs(mod(uHeading + (t.x - 0.5) * 62.0 - uSunAz + 540.0, 360.0) - 180.0);
  float toward = exp(-off * off / 1800.0);
  vec3 cool = mix(vec3(0.085, 0.135, 0.240), vec3(0.50, 0.66, 0.88), day);
  vec3 haze = mix(horizonColor(day, dusk), cool, max(dusk * (0.85 - 0.6 * toward), 0.35 * day * (1.0 - dusk)) * (1.0 - max(overcast(), uFog))) * 0.95;
  lit = mix(lit, haze, 1.0 - exp(-away / mix(24000.0, 9000.0, max(uRain, uSnow))));
  float morning = exp(-pow((uSunAlt - 3.0) / 10.0, 2.0)) * step(uSunAz, 180.0);
  float mist = smoothstep(1100.0, 850.0, height) * smoothstep(400.0, 2500.0, away);
  mist *= smoothstep(0.35, 0.75, fbm(vec2(t.x * 7.0 - uTime * 0.006, t.y * 26.0)));
  lit = mix(lit, haze * 1.05, uMist * mist * (0.2 + 0.6 * morning));
  // Weather fog, thinner around the summits.
  lit = mix(lit, haze, uFog * (1.0 - exp(-away / 3000.0)) * mix(1.0, 0.6, smoothstep(1500.0, 3200.0, height)));

  return vec4(lit, coverage);
}

// A bird seen from afar: two wings from the body, bent at the wrist. Coverage 0..1.
float bird(vec2 p, float span, float flap) {
  p.x = abs(p.x);
  vec2 wrist = vec2(0.5, 0.28 * flap + 0.08) * span, tip = vec2(1.0, 0.55 * flap - 0.04) * span;
  vec2 a = p - wrist * clamp(dot(p, wrist) / dot(wrist, wrist), 0.0, 1.0);
  vec2 b = p - wrist - (tip - wrist) * clamp(dot(p - wrist, tip - wrist) / dot(tip - wrist, tip - wrist), 0.0, 1.0);
  float thick = span * 0.13 * (1.0 - 0.6 * clamp(p.x / span, 0.0, 1.0));
  return smoothstep(thick + 1.0 / uSize.y, thick - 0.5 / uSize.y, min(length(a), length(b)));
}

// Two birds of prey circling below the sky, and now and then a flock crossing. p is in screen heights.
float birds(vec2 p, float horizon) {
  float aspect = uSize.x / uSize.y;
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float f = float(i);
    float turn = uTime * (0.22 - 0.06 * f) * (i == 0 ? 1.0 : -1.0) + f * 2.0;
    vec2 centre = vec2(aspect * (0.62 + 0.09 * f) + 0.08 * sin(uTime * 0.013 + f * 4.0), horizon + 0.2 + 0.07 * f);
    vec2 d = p - centre - vec2(cos(turn) * (0.09 - 0.03 * f), sin(turn) * 0.022);
    // Mostly gliding, a few beats now and then.
    float beat = smoothstep(0.75, 1.0, sin(uTime * 0.31 + f * 2.6));
    sum += bird(d, 0.011 - 0.002 * f, mix(0.35, sin(uTime * 9.0), beat));
  }
  float slot = floor(uTime / 55.0);
  float since = uTime - slot * 55.0;
  float way = hash(vec2(slot, 41.0)) < 0.5 ? -1.0 : 1.0;
  float along = since * 0.055 - 0.25;
  vec2 lead = vec2(way > 0.0 ? along : aspect - along, horizon + 0.1 + 0.2 * hash(vec2(slot, 17.0)) + 0.012 * sin(since * 0.4));
  vec2 from = p - lead;
  if (abs(from.x) < 0.25 && abs(from.y) < 0.1) {
    for (int i = 0; i < 7; i++) {
      float f = float(i);
      vec2 place = vec2(-way * (0.022 * f + 0.012 * hash(vec2(slot, f))), (mod(f, 2.0) * 2.0 - 1.0) * 0.006 * f + 0.014 * (hash(vec2(f, slot)) - 0.5));
      sum += bird(from - place - vec2(0.0, 0.003 * sin(uTime * 1.3 + f)), 0.0065, sin(uTime * 7.5 + f * 1.9 + hash(vec2(slot, f + 9.0)) * 6.0));
    }
  }
  return min(sum, 1.0);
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
  float water = data.b > 0.5 ? smoothstep(0.72, 0.95, data.g / data.b) : 0.0;

  vec4 near = land(t, dx, dy, day, dusk);
  vec3 col = near.a < 0.999 ? skyAt(uv, day, dusk) : vec3(0.0);
  col = mix(col, near.rgb, near.a);

  if (water > 0.0) {
    // Mirror: walk up the picture until the reflected ray runs into something.
    vec2 ripple = vec2(noise(vec2(t.x * 260.0 + uTime * 0.5, t.y * 900.0)), noise(vec2(t.x * 240.0, t.y * 800.0 - uTime * 0.7))) - 0.5;
    ripple *= 1.0 + min(abs(uWind), 40.0) / 20.0 + uRain;
    vec3 r = ray(t);
    float slope = -r.z / length(r.xy);
    float here = metres(data.r / data.b);
    vec2 hit = vec2(t.x, 2.0 * uHorizon - t.y);
    bool found = false;
    for (int i = 1; uReflections > 0.0 && i <= 48; i++) {
      float y = t.y + (2.0 * uHorizon - t.y + 0.35 - t.y) * float(i) / 48.0;
      vec3 other = textureLod(uData, vec2(t.x, y), 0.0).rgb;
      if (other.b < 0.5 || other.g / other.b > 0.72) continue;
      float there = metres(other.r / other.b);
      vec3 up = ray(vec2(t.x, y));
      if (there > here && up.z / length(up.xy) >= slope * (there - 2.0 * here) / there) {
        hit = vec2(t.x, y);
        found = true;
        break;
      }
    }
    hit += ripple * vec2(0.006, 0.004);
    vec3 mirrored = skyAt(vec2(uv.x, hit.y / scale.y), day, dusk);
    if (found) {
      vec4 shore = land(hit, dx, dy, day, dusk);
      mirrored = mix(mirrored, shore.rgb, shore.a);
    }
    vec3 deep = mix(vec3(0.01, 0.025, 0.05), mix(uWater.rgb, vec3(0.07, 0.11, 0.13), overcast()), day);
    float fresnel = clamp(uWater.a + 0.6 * pow(1.0 - clamp(slope * 2.0, 0.0, 1.0), 4.0), 0.0, 0.92);
    col = mix(col, mix(deep, mirrored, fresnel) + ripple.x * 0.025 * day, water);
  }

  vec2 p = gl_FragCoord.xy / uSize.y;
  // Birds fly by day in dry weather, in front of everything but the near trees.
  float flying = uBirds * day * (1.0 - smoothstep(0.0, 0.2, max(uRain, max(uSnow, uStorm)))) * (1.0 - 0.8 * uFog);
  if (flying > 0.0 && uv.y > uHorizon / scale.y && (near.a < 0.5 || metres(data.r / data.b) > 1500.0)) {
    vec3 dark = mix(vec3(0.035, 0.035, 0.045), col, 0.18);
    col = mix(col, dark, birds(p, uHorizon / scale.y) * flying);
  }
  col = precipitation(col, 3, 5, day);
  color = vec4(finish(col, near.a, day), 1.0);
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
    free = data.b > 0.5 ? smoothstep(0.72, 0.95, data.g / data.b) : 0.0;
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
uniform vec3 uColours[${3 * MOST_TREES}];  // three for the leaves of each
out vec2 at;              // in the sprite, 0..1
flat out vec4 cell;
flat out float bends;
flat out mat3 colours;
flat out float swaying;
flat out float phase;

void main() {
  vec4 place = uPlaces[gl_InstanceID];
  cell = uCells[gl_InstanceID];
  at = vec2(gl_VertexID & 1, float(gl_VertexID / 2) / float(${TREE_STEPS}));
  phase = hash(vec2(gl_InstanceID, 77.0)) * 40.0;
  bends = uBends[gl_InstanceID];
  colours = mat3(uColours[gl_InstanceID * 3], uColours[gl_InstanceID * 3 + 1], uColours[gl_InstanceID * 3 + 2]);
  swaying = bends * uSway * (0.35 + min(abs(uWind), 40.0) / 32.0);
  vec2 p = place.xy + at * place.zw;
  // The wind leans on them, and they swing around that; gusts run over them, so they swing now more, now less.
  float gust = 1.0 + 0.5 * sin(uTime * 0.37 - place.x * 5.0);
  float bend = 0.45 * sign(uWind) + gust * (0.6 * sin(uTime * 1.1 + phase) + 0.25 * sin(uTime * 2.4 + phase * 1.7));
  p.x += swaying * bend * 0.035 * at.y * at.y * place.w * uSize.y / uSize.x;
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
out vec4 color;

void main() {
  // The boughs nod, the more the farther out they are.
  float reach = abs(at.x - 0.5) * 2.0;
  float beat = noise(vec2(at.y * 13.0, phase + (at.x < 0.5 ? 3.0 : 9.0))) * 12.0;
  vec2 from = at + vec2(0.25, 1.0) * swaying * reach * 0.010 * sin(uTime * 2.7 + beat);
  vec2 t = cell.xy + clamp(from, 0.0, 1.0) * cell.zw;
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
    albedo = mix(albedo, vec3(0.92, 0.94, 0.96), snow);
  } else {
    // The last snow lies on top; where it is gone the wood and the needles below show.
    snow = shape.b * smoothstep(1.0 - uTreeSnow, 1.35 - 1.1 * uTreeSnow, 0.25 + 0.75 * max(n.y, 0.0));
    // In a thaw that is most of them, and last year's grass.
    vec3 bare = bends > 0.0 ? vec3(0.20, 0.25, 0.15) : vec3(0.36, 0.33, 0.15);
    bare = mix(bare, vec3(0.11, 0.14, 0.10), smoothstep(0.4, 0.8, uTreeSnow));
    albedo *= mix(vec3(1.0), bare, max(shape.b - snow, 0.0));
  }
  albedo *= 1.0 - 0.2 * uRain;

  vec3 lit = albedo * illumination(normal, sunFacing(normal, snow), snow, day, dusk);
  // With the Sun behind them the thin outer parts light up, and green ones glow all over, most of all leaves.
  float behind = max(dot(ahead, direction(max(uSunAlt, 2.0), uSunAz)), 0.0);
  float through = pow(1.0 - near, 2.0) * (0.3 + 0.3 * snow) + uGreen * (0.2 + 0.25 * leaf) * (1.0 - snow);
  lit += albedo * sunColor() * behind * behind * through * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - overcast());
  // By day light bounces about between the snowy boughs, which makes their snow brighter and less blue.
  float bounced = snow * day * (1.0 - dusk);
  lit = mix(lit, vec3(dot(lit, vec3(0.25, 0.65, 0.10))) * vec3(0.97, 1.0, 1.06), 0.45 * bounced) * (1.0 + 0.18 * bounced);
  lit = mix(lit, horizonColor(day, dusk), 0.28 * uFog);
  color = vec4(finish(precipitation(lit, 2, 3, day), 1.0, day), 1.0) * seen.a * uShown;
}`;
