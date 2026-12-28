export const vertex = `#version 300 es
void main() {
  // One triangle that covers the screen.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const fragment = `#version 300 es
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
uniform float uSway;

// Season, see seasons.js.
uniform vec3 uSeason;     // spring, autumn, winter, 0..1
uniform float uSnowLine;  // metres above sea level
uniform float uGround;    // snow lying at the place of the weather report, 0..1

// The prerendered mountains, see scene/build.py.
uniform sampler2D uNormal;
uniform sampler2D uData;
uniform sampler2D uShadow;
uniform float uTanHalf;   // tangent of half the horizontal field of view
uniform float uHorizon;   // height of the horizon in the pictures, 0..1
uniform float uCameraZ;   // metres above sea level
out vec4 color;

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

vec3 direction(float altitude, float azimuth) {
  float a = radians(altitude), z = radians(azimuth);
  return vec3(sin(z) * cos(a), cos(z) * cos(a), sin(a));   // east, north, up
}

// How much the sky is closed.
float overcast() {
  return smoothstep(0.55, 0.95, uCloud);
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

vec3 skyAt(vec2 uv, float day, float dusk) {
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  vec3 zenith = mix(vec3(0.020, 0.038, 0.095), vec3(0.16, 0.39, 0.74), day);
  vec3 sky = mix(horizonColor(day, dusk), zenith, pow(clamp((uv.y - 0.3) / 0.7, 0.0, 1.0), 0.6));

  // Stars.
  vec2 grid = p * 150.0;
  vec2 cell = floor(grid);
  float magnitude = pow(hash(cell + 11.0), 7.0);
  vec2 at = 0.25 + 0.5 * vec2(hash(cell + 23.0), hash(cell + 37.0));
  float pixel = 150.0 / uSize.y;
  float star = step(0.88, hash(cell)) * (0.22 + 1.2 * magnitude) * exp(-pow(length(fract(grid) - at) / (pixel * (0.75 + 0.7 * magnitude)), 2.0));
  float twinkle = 0.65 + 0.35 * sin(uTime * 2.0 + hash(floor(grid) + 5.0) * 40.0);
  sky += star * twinkle * smoothstep(-4.0, -12.0, uSunAlt) * smoothstep(0.25, 0.55, uv.y)
    * (1.0 - smoothstep(0.2, 0.8, uCloud));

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

  // Drifting clouds, more and lower the more of the sky they cover, then a closed grey layer.
  float lift = 0.55 / (0.22 + max(uv.y - uHorizon, 0.0));
  vec2 q = vec2((uv.x - 0.5) * aspect * (0.7 + 0.4 * lift) - uDrift, lift * 5.5);
  q += 0.35 * fbm(q * 1.7 + 9.0);
  float shape = fbm(q);
  float thick = fbm(q + vec2(normalize(sun - p + 1e-4).x, -normalize(sun - p + 1e-4).y) * 0.16);
  float from = mix(0.72, 0.24, uCloud);
  float cloud = smoothstep(from, from + 0.3, shape);
  cloud *= smoothstep(mix(0.45, 0.2, uCloud), 0.7, uv.y) * smoothstep(0.0, 0.15, uCloud);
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

// The pictures cover the screen, anchored at the bottom: wide screens lose sky, narrow ones the sides.
vec2 pictureScale() {
  float ratio = uSize.x / uSize.y / PICTURE;
  return ratio > 1.0 ? vec2(1.0, 1.0 / ratio) : vec2(ratio, 1.0);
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
  float base = -9.0;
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
  vec3 n = normalize(textureGrad(uNormal, t, dx, dy).rgb / coverage * 2.0 - 1.0);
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
  albedo = mix(albedo, vec3(0.075, 0.17, 0.095) * (0.7 + 0.6 * grain), smoothstep(0.42, 0.59, material));

  // Larches turn in autumn.
  float larch = autumn * smoothstep(0.45, 0.65, fbm(ground * 0.05 + 31.0)) * smoothstep(0.22, 0.42, material);
  albedo = mix(albedo, vec3(0.42, 0.22, 0.03) * (0.7 + 0.6 * grain), larch);

  // Snow above the snow line of the season, and everywhere when it lies at the reported place.
  float line = mix(uSnowLine, 0.0, uGround);
  float snow = smoothstep(line - 300.0, line + 350.0, height + (fbm(ground * 0.02) - 0.5) * 500.0 + (n.z - 0.7) * 900.0) * smoothstep(0.42, 0.66, n.z + (grain - 0.5) * 0.12);
  // The forest hides it, in winter the crowns are dusted.
  float dusting = max(winter, uGround) * smoothstep(0.3, 0.8, grain);
  snow *= mix(1.0, 0.7 * dusting, smoothstep(0.2, 0.4, material));
  albedo = mix(albedo, vec3(0.90, 0.93, 0.98), snow);

  // Texture of the forest: single tops with a light and a shaded flank and dark gaps, in stands of
  // different greens. A top is about 16 m, seen no smaller than a few pixels.
  float wooded = smoothstep(0.24, 0.4, material) * (1.0 - smoothstep(0.66, 0.74, material));
  if (wooded > 0.0) {
    float tall = 16.0 / away / (2.0 * uTanHalf / PICTURE);     // height of a tree in the picture
    float pixel = dy.y;
    float size = max(tall, pixel * 9.0);
    vec3 tree = crown(t / vec2(size * 0.55 / PICTURE, size * 0.62), uSunAz < uHeading ? -1.0 : 1.0);
    float detail = wooded * smoothstep(pixel * 2.0, pixel * 8.0, tall + pixel * 4.0);
    float stand = 0.67 * noise(ground * vec2(0.02, 0.06) + 7.0) + 0.33 * noise(ground * vec2(0.05, 0.13));
    vec3 green = albedo * mix(vec3(0.85, 0.98, 1.10), vec3(1.65, 1.42, 0.85), smoothstep(0.3, 0.72, stand));
    green *= (0.72 + 0.6 * tree.x) * (0.8 + 0.5 * tree.z) * (1.0 + 0.5 * tree.y * tree.z) * 1.1;
    green *= 0.88 + 0.24 * noise(t / (pixel * vec2(2.2, 1.5)));   // needles
    albedo = mix(albedo, mix(green, albedo * 1.1, snow), detail);
  }

  albedo *= 1.0 - 0.2 * uRain;   // wet ground is darker

  vec3 sunDir = direction(max(uSunAlt, 2.0), uSunAz);
  float baked = uSunAz < 180.0
    ? mix(shadows.r, shadows.g, smoothstep(105.0, 180.0, uSunAz))
    : mix(shadows.g, shadows.b, smoothstep(180.0, 255.0, uSunAz));
  vec3 sunColor = mix(vec3(1.25, 0.60, 0.32), vec3(1.15, 1.08, 0.95), smoothstep(0.0, 25.0, uSunAlt));
  vec3 light = sunColor * max(dot(n, sunDir), 0.0) * baked * smoothstep(-2.0, 5.0, uSunAlt) * (1.0 - 0.9 * overcast());
  vec3 ambient = mix(vec3(0.12, 0.17, 0.31), vec3(0.48, 0.56, 0.72), day);
  ambient = mix(ambient, vec3(0.42, 0.32, 0.38), dusk * 0.6);
  ambient = mix(ambient, vec3(dot(ambient, vec3(0.333))) * 1.15, overcast()) * (1.0 - 0.2 * uRain);
  vec3 fill = normalize(vec3(-sunDir.xy, 0.55));
  light += ambient * (0.40 + 0.35 * n.z + 0.55 * max(dot(n, fill), 0.0));
  float moonUp = smoothstep(-2.0, 5.0, uMoonAlt);
  light += vec3(0.16, 0.22, 0.36) * moonUp * uMoonLit * (1.0 - day) * (1.0 - 0.85 * overcast()) * max(dot(n, direction(max(uMoonAlt, 5.0), uMoonAz)), 0.0);
  vec3 lit = albedo * (light + lightning() * 1.2 * (0.4 + 0.6 * n.z));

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

// How far the crowns at a point of the pictures lean, in picture widths. Only trees near enough to see move.
vec2 sway(vec2 t, vec2 pixel) {
  float strength = 0.35 + min(abs(uWind), 45.0) / 18.0;
  float gust = 0.6 + 0.4 * noise(vec2(t.x * 5.0 - uTime * 0.25 * sign(uWind + 0.1), t.y * 4.0));
  float phase = noise(t * vec2(110.0, 70.0)) * 9.0;
  float lean = sin(uTime * 1.9 + phase) + 0.4 * sin(uTime * 3.7 + phase * 1.7);
  vec2 offset = vec2(lean * strength * gust * pixel.x * 1.3, 0.0);
  // Both ends have to be tree or one of them, so that the outline against the sky moves too.
  float tree = 0.0;
  for (int i = 0; i < 2; i++) {
    vec3 d = textureLod(uData, t + offset * float(i), 0.0).rgb;
    if (d.b < 0.4) continue;
    float m = d.g / d.b;
    tree = max(tree, smoothstep(0.3, 0.45, m) * (1.0 - smoothstep(0.64, 0.72, m)) * (1.0 - smoothstep(900.0, 3500.0, metres(d.r / d.b))));
  }
  return offset * tree;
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

// Falling streaks in three depths. p is in screen heights.
float rainfall(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float s = 1.0 + float(i) * 0.6;
    vec2 g = vec2((p.x - p.y * uWind * 0.008) * 70.0 * s, p.y * 9.0 * s);
    g.y += uTime * 16.0 + hash(vec2(floor(g.x), float(i))) * 7.0;
    vec2 f = fract(g);
    float drop = step(1.0 - 0.3 * uRain, hash(floor(g) + float(i) * 31.0));
    sum += drop * smoothstep(0.16, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.3, f.y) * smoothstep(1.0, 0.4, f.y) / s;
  }
  return sum;
}

float snowfall(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float s = 14.0 * (1.0 + float(i) * 0.7);
    vec2 g = p * s;
    g += vec2(-uTime * uWind * 0.06, uTime * (1.4 - 0.2 * float(i))) + float(i) * 17.3;
    float h = hash(floor(g) + float(i) * 13.0);
    vec2 centre = vec2(0.5 + 0.25 * sin(uTime * 0.8 + h * 40.0), 0.3 + 0.4 * hash(floor(g) + 71.0));
    float flake = step(1.0 - 0.6 * uSnow, h) * smoothstep(0.13, 0.04, length(fract(g) - centre));
    sum += flake * (1.0 - 0.22 * float(i));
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
  if (uSway > 0.0) {
    vec2 lean = sway(t, vec2(dx.x, dy.y));
    if (lean.x != 0.0) {
      t += lean;
      data = textureGrad(uData, t, dx, dy).rgb;
    }
  }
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
    vec3 deep = mix(vec3(0.01, 0.025, 0.05), mix(vec3(0.02, 0.17, 0.19), vec3(0.07, 0.11, 0.13), overcast()), day);
    float fresnel = clamp(0.35 + 0.6 * pow(1.0 - clamp(slope * 2.0, 0.0, 1.0), 4.0), 0.0, 0.92);
    col = mix(col, mix(deep, mirrored, fresnel) + ripple.x * 0.025 * day, water);
  }

  vec2 p = gl_FragCoord.xy / uSize.y;
  // Birds fly by day in dry weather, in front of everything but the near trees.
  float flying = uBirds * day * (1.0 - smoothstep(0.0, 0.2, max(uRain, max(uSnow, uStorm)))) * (1.0 - 0.8 * uFog);
  if (flying > 0.0 && uv.y > uHorizon / scale.y && (near.a < 0.5 || metres(data.r / data.b) > 1500.0)) {
    vec3 dark = mix(vec3(0.035, 0.035, 0.045), col, 0.18);
    col = mix(col, dark, birds(p, uHorizon / scale.y) * flying);
  }
  if (uPrecipitation * uRain > 0.0) col = mix(col, mix(vec3(0.25, 0.30, 0.40), vec3(0.80, 0.84, 0.90), day), min(rainfall(p), 1.0) * 0.4);
  if (uPrecipitation * uSnow > 0.0) col = mix(col, mix(vec3(0.45, 0.50, 0.62), vec3(0.97, 0.98, 1.0), day), min(snowfall(p), 1.0) * 0.85);

  // Highlights roll off instead of clipping, and a little noise hides the banding of smooth gradients.
  vec3 over = max(col - 0.70, 0.0);
  col = min(col, 0.70) + 0.30 * (1.0 - exp(-over / 0.42));
  col += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 91.0) - 1.0) / 255.0;
  color = vec4(col, 1.0);
}`;
