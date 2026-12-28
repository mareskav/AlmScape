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
uniform sampler2D uRelief;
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
  float lift = 0.55 / (0.22 + max(uv.y - uHorizon, 0.0));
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
  vec3 horizon = mix(vec3(0.085, 0.135, 0.240), vec3(0.70, 0.785, 0.865), day);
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
  light += vec3(0.16, 0.22, 0.36) * moonUp * uMoonLit * (1.0 - day) * (1.0 - 0.85 * overcast()) * max(dot(n, direction(max(uMoonAlt, 5.0), uMoonAz)), 0.0);
  return light + lightning() * 1.2 * (0.4 + 0.6 * n.z);
}

// Falling streaks in up to three depths, the nearest first. p is in screen heights.
float rainfall(vec2 p, int depths) {
  float sum = 0.0;
  for (int i = 0; i < depths; i++) {
    float s = 1.0 + float(i) * 0.9;
    vec2 g = vec2((p.x - p.y * (uWind * 0.008 + 0.012 * float(i))) * 95.0 * s, p.y * 5.0 * s);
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
  float open = l * (1.0 + mix(1.5, 1.0, day) * land * exp(-6.0 * l)) * (1.0 + 0.05 * day);
  float s = min(open, 1.0);
  open += 0.9 * day * s * (1.0 - s) * (s - 0.62);   // contrast, around the tone of snow in the shade
  col *= open / l;
  // Pale colours gain more than those already strong; none under a grey sky, and in the dark little colour is left.
  float strong = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  return max(mix(vec3(open), col, mix(1.0 - 0.45 * land, 1.0 + 0.10 * (1.0 - min(strong * 1.6, 1.0)) * (1.0 - overcast()), day)), 0.0);
}

// Rain and snow in front of something, in as many depths as there is room for before it.
vec3 precipitation(vec3 col, int streaks, int flakes, float day) {
  vec2 p = gl_FragCoord.xy / uSize.y;
  if (uPrecipitation * uRain > 0.0) col = mix(col, mix(vec3(0.25, 0.30, 0.40), vec3(0.78, 0.81, 0.85), day), min(rainfall(p, streaks), 1.0) * 0.24);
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
  float thick = fbm((q + vec2(normalize(sun - p + 1e-4).x, -normalize(sun - p + 1e-4).y) * 0.13) * 1.25, 4);
  vec3 cloudColor = mix(vec3(0.07, 0.085, 0.13), vec3(0.97, 0.97, 0.99), day);
  cloudColor = mix(cloudColor, vec3(1.0, 0.60, 0.42), dusk * 0.7);
  float shade = clamp(0.62 + (shape - thick) * 3.6 - 0.5 * smoothstep(0.55, 0.85, shape), 0.0, 1.0);
  cloudColor = mix(cloudColor * vec3(0.66, 0.70, 0.77), cloudColor * 1.04, shade);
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

// The lit land at a point of the pictures; coverage goes to alpha.
vec4 land(vec2 t, vec2 dx, vec2 dy, float day, float dusk) {
  vec3 data = textureGrad(uData, t, dx, dy).rgb;
  if (data.b < 0.004) return vec4(0.0);
  float all = t.y < uHorizon ? 1.0 : data.b;     // what is not sky
  float away = metres(data.r / all);
  float material = data.g / data.b;
  vec3 n = textureGrad(uNormal, t, dx, dy).rgb / all * 2.0 - 1.0;
  vec3 shadows = textureGrad(uShadow, t, dx, dy).rgb / all;
  vec3 relief = textureGrad(uRelief, t, dx, dy).rgb / all;
  float open = relief.r, tone = clamp(relief.g, 0.0, 1.0);

  // The normals of trees are shorter, see materials() in scene/build.py. That gives their share of the pixel,
  // and with it what the ground beside them is.
  float grown = clamp((0.97 - length(n)) / 0.33, 0.0, 1.0) * smoothstep(0.22, 0.32, material);
  float floor_ = clamp((material - 0.6 * grown) / max(1.0 - grown, 0.05), 0.0, 0.4);
  float leafy = smoothstep(0.595, 0.625, material + 0.35 * (1.0 - grown)) * grown;
  n = normalize(n);

  vec3 view = normalize(ray(t));
  float height = uCameraZ + away * view.z;
  vec2 ground = vec2(t.x * 900.0, t.y * 560.0);
  float close = 1.0 - smoothstep(150.0, 1400.0, away);
  float grain = noise(ground * 1.7) * 0.5 + noise(ground * 0.3) * 0.5;
  float wide = noise(ground * vec2(0.021, 0.06) + 7.0) * 0.65 + noise(ground * vec2(0.055, 0.15)) * 0.35;

  // Rock, from wet and dark to bleached, and yellowish here and there.
  vec3 rock = mix(vec3(0.235, 0.235, 0.24), vec3(0.525, 0.51, 0.48), tone) * mix(vec3(0.97, 0.99, 1.02), vec3(1.04, 1.0, 0.94), wide);
  float spring = uSeason.x, autumn = uSeason.y, winter = uSeason.z;
  float summer = 1.0 - spring - autumn - winter;
  float patches = clamp(0.5 + 0.9 * (tone - 0.5) + 0.7 * (wide - 0.5) + 0.35 * (grain - 0.5) * (0.4 + close), 0.0, 1.0);
  // Grass up in the mountains is thin and yellower than on the pastures.
  float high = smoothstep(1200.0, 2100.0, height);
  vec3 lush = summer * vec3(0.155, 0.205, 0.075) + spring * vec3(0.165, 0.215, 0.08) + autumn * vec3(0.225, 0.195, 0.09) + winter * vec3(0.20, 0.175, 0.115);
  vec3 dry = summer * vec3(0.300, 0.340, 0.150) + spring * vec3(0.335, 0.355, 0.165) + autumn * vec3(0.43, 0.355, 0.175) + winter * vec3(0.36, 0.315, 0.215);
  vec3 meadow = mix(lush, dry, clamp(patches + 0.25 * high, 0.0, 1.0)) * mix(vec3(1.0), vec3(1.04, 0.95, 0.92), high);
  vec3 albedo = mix(rock, meadow, smoothstep(0.02, 0.19, floor_));
  albedo = mix(albedo, vec3(0.13, 0.14, 0.08) * (0.7 + 0.6 * tone), smoothstep(0.22, 0.39, floor_));

  // Snow above the snow line of the season, and everywhere when it lies at the reported place. It comes to
  // the hollows and ledges first; steep faces never keep it.
  float snow = 0.0, load = 0.0;
  float line = mix(uSnowLine, 0.0, uGround);
  if (height > line - 900.0) {
    // Lower down on the shaded north sides than on the sunny ones.
    load = smoothstep(line - 450.0, line + 450.0, height + (wide - 0.5) * 300.0 + n.y * 200.0);
    float need = mix(1.25, 0.36, sqrt(load));
    snow = smoothstep(need - 0.07, need + 0.07, relief.b + 0.16 * (tone - 0.5) + 0.05 * (grain - 0.5) + 0.05 * smoothstep(0.03, 0.15, floor_));
    // The pictures carry small bumps of rock, which snow evens out.
    if (snow > 0.0) {
      vec3 even = textureGrad(uNormal, t, dx * 5.0, dy * 5.0).rgb * 2.0 - 1.0;
      n = normalize(mix(n, normalize(even), 0.6 * snow * smoothstep(0.6, 1.0, data.b) * (1.0 - grown)));
    }
    if (snow * close > 0.0) {
      // The wind packs low ridges into it.
      vec2 q = ground * vec2(0.05, 0.22) + 1.5 * noise(ground * 0.03);
      n = normalize(n + vec3(0.25, -0.5, 0.0) * (noise(q + vec2(0.0, 0.35)) - noise(q - vec2(0.0, 0.35))) * close * snow * 0.4);
    }
  }
  albedo = mix(albedo, vec3(0.72, 0.74, 0.77) * (0.97 + 0.04 * tone), snow);
  load *= max(winter, uGround);

  if (grown > 0.0) {
    // Every tree has its own green, and so has every stand. Leaves: fresh in spring, in mixed colours in autumn,
    // bare twigs in winter.
    vec3 needles = mix(vec3(0.125, 0.155, 0.09), vec3(0.25, 0.28, 0.135), clamp(0.55 * tone + 0.9 * wide - 0.25, 0.0, 1.0));
    float turned = clamp(0.5 + 1.3 * (tone - 0.5) + 0.8 * (wide - 0.5), 0.0, 1.0);
    vec3 leaves = summer * mix(vec3(0.125, 0.165, 0.065), vec3(0.235, 0.275, 0.11), tone) + spring * mix(vec3(0.18, 0.24, 0.08), vec3(0.31, 0.37, 0.14), tone)
      + winter * mix(vec3(0.20, 0.175, 0.145), vec3(0.29, 0.26, 0.215), tone) + autumn * mix(vec3(0.42, 0.33, 0.12), vec3(0.36, 0.185, 0.075), turned);
    vec3 tree = mix(needles, leaves, leafy) * (0.86 + 0.28 * grain);
    // Snow lies on the upper branches, more on some trees than on others.
    float laden = load * smoothstep(0.15, 0.80, open * 0.7 + 0.35 * n.z + 0.5 * (tone - 0.5) + 0.4 * (grain - 0.5)) * (1.0 - 0.55 * leafy);
    tree = mix(tree, vec3(0.78, 0.81, 0.86), 0.8 * laden);
    albedo = mix(albedo, tree, grown);
    snow = mix(snow, laden, grown);
  }

  albedo *= 1.0 - 0.2 * uRain;   // wet ground is darker

  float baked = uSunAz < 180.0
    ? mix(shadows.r, shadows.g, smoothstep(105.0, 180.0, uSunAz))
    : mix(shadows.g, shadows.b, smoothstep(180.0, 255.0, uSunAz));
  float facing = sunFacing(n, max(snow, 0.8 * grown));   // light spreads among the needles, too
  vec3 lit = albedo * illumination(n, facing * baked, mix(0.18, 0.45, grown) + mix(0.92, 0.75, grown) * open, snow, day, dusk);
  // Single crystals flash in the sun, close by only.
  float glint = snow * (1.0 - grown) * (1.0 - smoothstep(60.0, 500.0, away));
  if (glint > 0.0) lit += sunColor() * glint * facing * baked * smoothstep(0.0, 6.0, uSunAlt) * (1.0 - overcast())
    * 0.35 * smoothstep(0.994, 1.0, hash(floor(t / (vec2(dx.x, dy.y) * 1.5))));

  // The air scatters blue light the most: distant shadows turn blue before the sunlit parts fade.
  float off = abs(mod(uHeading + (t.x - 0.5) * 62.0 - uSunAz + 540.0, 360.0) - 180.0);
  float toward = exp(-off * off / 1800.0);
  vec3 cool = mix(vec3(0.085, 0.135, 0.240), vec3(0.54, 0.655, 0.80), day);
  vec3 haze = mix(horizonColor(day, dusk), cool, max(dusk * (0.85 - 0.6 * toward), 0.6 * day * (1.0 - dusk)) * (1.0 - max(overcast(), uFog))) * 0.95;
  // Most of it lies in the valleys.
  float air = away * mix(1.25, 0.7, smoothstep(900.0, 2800.0, height));
  lit = mix(lit, haze, 1.0 - exp(-air * mix(vec3(3.8e-5, 5.0e-5, 6.8e-5), vec3(1.9e-4), max(uRain, uSnow))));
  float morning = exp(-pow((uSunAlt - 3.0) / 10.0, 2.0)) * step(uSunAz, 180.0);
  float mist = uMist * smoothstep(1100.0, 850.0, height) * smoothstep(400.0, 2500.0, away);
  if (mist > 0.0) {
    mist *= smoothstep(0.35, 0.75, fbm(vec2(t.x * 7.0 - uTime * 0.006, t.y * 26.0)));
    lit = mix(lit, haze * 1.05, mist * (0.12 + 0.68 * morning));
  }
  // Weather fog, thinner around the summits.
  lit = mix(lit, haze, uFog * (1.0 - exp(-away / 3000.0)) * mix(1.0, 0.6, smoothstep(1500.0, 3200.0, height)));

  return vec4(lit, data.b);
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
  float water = t.y < uHorizon ? 1.0 - data.b : 0.0;     // what is neither land nor sky
  float away = metres(data.r / (t.y < uHorizon ? 1.0 : max(data.b, 0.004)));

  vec4 near = land(t, dx, dy, day, dusk);
  vec3 col = vec3(0.0);
  if (water > 0.004) {
    vec3 r = ray(t);
    // The waves in metres, longer than they are wide, and calm places among rougher ones.
    vec2 place = vec2(r.x * away, away);
    float wind = min(abs(uWind), 40.0) / 40.0;
    float rough = smoothstep(0.25, 0.75, 0.6 * noise(place * vec2(0.0035, 0.0016) + uTime * 0.004) + 0.4 * noise(place * vec2(0.014, 0.005)) + 0.35 * (wind - 0.4) + 0.2 * uRain);
    vec2 ripple = vec2(noise(vec2(t.x * 150.0 + uTime * 0.4, t.y * 1100.0)), noise(vec2(t.x * 90.0, t.y * 700.0 - uTime * 0.8))) - 0.5;
    // Mirror: walk up the picture until the reflected ray runs into something.
    float slope = -r.z / length(r.xy);
    vec2 hit = vec2(t.x, 2.0 * uHorizon - t.y);
    bool found = false;
    for (int i = 1; uReflections > 0.0 && i <= 48; i++) {
      float y = t.y + (2.0 * uHorizon - t.y + 0.35 - t.y) * float(i) / 48.0;
      vec3 other = textureLod(uData, vec2(t.x, y), 0.0).rgb;
      if (other.b < 0.5) continue;
      float there = metres(other.r / (y < uHorizon ? 1.0 : other.b));
      vec3 up = ray(vec2(t.x, y));
      if (there > away && up.z / length(up.xy) >= slope * (there - 2.0 * away) / there) {
        hit = vec2(t.x, y);
        found = true;
        break;
      }
    }
    hit += ripple * mix(vec2(0.002, 0.007), vec2(0.004, 0.030), rough);
    vec3 mirrored = skyAt(vec2(uv.x, max(hit.y, uHorizon) / scale.y), day, dusk);
    if (found) {
      // Waves draw reflections out and blur them.
      float smear = mix(2.0, 7.0, rough);
      vec4 shore = land(hit, dx * smear, dy * smear, day, dusk);
      mirrored = mix(mirrored, shore.rgb, shore.a);
    }
    // Rough water shows more of the sky above and less of the shore.
    mirrored = mix(mirrored, mix(horizonColor(day, dusk), vec3(0.34, 0.47, 0.64) * day, 0.5 * (1.0 - overcast())), 0.30 * rough);
    vec3 deep = mix(vec3(0.01, 0.025, 0.05), mix(uWater.rgb * vec3(1.5, 1.05, 0.95), vec3(0.07, 0.10, 0.11), overcast()), day) * (1.0 - 0.6 * dusk);
    float fresnel = clamp(uWater.a + 0.6 * pow(1.0 - clamp(slope * 2.0, 0.0, 1.0), 4.0), 0.0, 0.92);
    col = mix(deep, mirrored, fresnel) * (1.0 + 0.10 * ripple.y);
  } else if (near.a < 0.999) col = skyAt(uv, day, dusk);
  col = mix(col, near.rgb, near.a);

  vec2 p = gl_FragCoord.xy / uSize.y;
  // Birds fly by day in dry weather, in front of everything but the near trees.
  float flying = uBirds * day * (1.0 - smoothstep(0.0, 0.2, max(uRain, max(uSnow, uStorm)))) * (1.0 - 0.8 * uFog);
  if (flying > 0.0 && uv.y > uHorizon / scale.y && (near.a < 0.5 || away > 1500.0)) {
    vec3 dark = mix(vec3(0.035, 0.035, 0.045), col, 0.18);
    col = mix(col, dark, birds(p, uHorizon / scale.y) * flying);
  }
  col = precipitation(col, 3, 5, day);
  color = vec4(finish(col, max(near.a, water), day), 1.0);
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
    free = t.y < uHorizon ? 1.0 - data.b : 0.0;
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

  vec3 lit = albedo * illumination(normal, sunFacing(normal, snow), 1.0, snow, day, dusk);
  // With the Sun behind them the thin outer parts light up, and green ones glow all over, most of all leaves.
  float behind = max(dot(ahead, direction(max(uSunAlt, 2.0), uSunAz)), 0.0);
  float through = pow(1.0 - near, 2.0) * (0.3 + 0.3 * snow) + uGreen * (0.2 + 0.25 * leaf) * (1.0 - snow);
  lit += albedo * sunColor() * behind * behind * through * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - overcast());
  // By day light bounces about between the snowy boughs, which makes the shade on their snow less blue. A bit darker, or the sunny side would be plain white.
  float bounced = snow * day * (1.0 - dusk);
  lit = mix(lit, vec3(dot(lit, vec3(0.25, 0.65, 0.10))) * vec3(0.97, 1.0, 1.06), 0.45 * bounced) * (1.0 - 0.12 * bounced);
  lit = mix(lit, horizonColor(day, dusk), 0.28 * uFog);
  color = vec4(finish(precipitation(lit, 2, 3, day), 1.0, day), 1.0) * seen.a * uShown;
}`;
