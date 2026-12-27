export const vertex = `#version 300 es
void main() {
  // One triangle that covers the screen.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const fragment = `#version 300 es
precision highp float;

uniform vec2 uSize;
uniform float uTime;
uniform vec2 uSun;        // position in screen space, x 0..1, y 0..1
uniform vec2 uMoon;
uniform float uSunAlt;    // degrees
uniform float uSunAz;
uniform float uMoonAlt;
uniform float uMoonAz;
uniform float uMoonLit;   // 0..1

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

vec3 horizonColor(float day, float dusk) {
  vec3 horizon = mix(vec3(0.085, 0.135, 0.240), vec3(0.62, 0.77, 0.92), day);
  return mix(horizon, vec3(0.98, 0.49, 0.26), dusk * 0.85);
}

vec3 skyAt(vec2 uv, float day, float dusk) {
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  vec3 zenith = mix(vec3(0.020, 0.038, 0.095), vec3(0.16, 0.39, 0.74), day);
  vec3 sky = mix(horizonColor(day, dusk), zenith, pow(clamp((uv.y - 0.3) / 0.7, 0.0, 1.0), 0.6));

  // Stars.
  vec2 grid = uv * uSize / 3.0;
  float star = step(0.9965, hash(floor(grid)));
  float twinkle = 0.65 + 0.35 * sin(uTime * 2.0 + hash(floor(grid) + 5.0) * 40.0);
  sky += star * twinkle * smoothstep(-4.0, -12.0, uSunAlt) * 0.8 * smoothstep(0.3, 0.6, uv.y);

  // Sun and its glow.
  vec2 sun = vec2(uSun.x * aspect, uSun.y);
  float ds = distance(p, sun);
  vec3 sunColor = mix(vec3(1.0, 0.55, 0.25), vec3(1.0, 0.96, 0.86), smoothstep(0.0, 25.0, uSunAlt));
  float sunUp = smoothstep(-6.0, 0.0, uSunAlt);
  sky += sunColor * sunUp * (0.35 * exp(-ds * 7.0) + 0.25 * exp(-ds * 25.0));
  sky = mix(sky, sunColor * 1.15, sunUp * smoothstep(0.028, 0.024, ds));

  // Moon: a sphere lit from the direction of the Sun.
  vec2 moon = vec2(uMoon.x * aspect, uMoon.y);
  vec2 md = (p - moon) / 0.026;
  float r2 = dot(md, md);
  float moonUp = smoothstep(-2.0, 2.0, uMoonAlt);
  if (r2 < 1.0 && moonUp > 0.0) {
    vec3 n = vec3(md, sqrt(1.0 - r2));
    float phase = acos(clamp(2.0 * uMoonLit - 1.0, -1.0, 1.0));
    vec2 toSun = normalize(sun - moon + vec2(1e-4, 0.0));
    float lit = smoothstep(-0.05, 0.15, dot(n, vec3(toSun * sin(phase), cos(phase))));
    float maria = 0.75 + 0.35 * fbm(md * 2.3 + 4.0);
    vec3 face = vec3(0.92, 0.93, 0.90) * maria;
    float alpha = moonUp * smoothstep(1.0, 0.85, r2);
    sky = mix(sky, mix(sky + face * 0.04, face, lit), alpha * mix(1.0, 0.75, day));
  }
  sky += vec3(0.35, 0.42, 0.55) * moonUp * uMoonLit * (1.0 - day) * 0.18 * exp(-distance(p, moon) * 9.0);

  // Thin drifting clouds.
  float cloud = smoothstep(0.52, 0.82, fbm(vec2(p.x * 1.6 + uTime * 0.012, uv.y * 5.0)));
  cloud *= smoothstep(0.42, 0.7, uv.y);
  vec3 cloudColor = mix(vec3(0.07, 0.085, 0.13), vec3(0.97, 0.97, 0.99), day);
  cloudColor = mix(cloudColor, vec3(1.0, 0.60, 0.42), dusk * 0.7);
  return mix(sky, cloudColor, cloud * 0.65);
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
  vec3 rock = mix(vec3(0.30, 0.29, 0.30), vec3(0.50, 0.48, 0.46), grain);
  vec3 meadow = mix(vec3(0.16, 0.27, 0.07), vec3(0.36, 0.44, 0.15), smoothstep(0.25, 0.75, fbm(ground * 0.11)));
  vec3 albedo = mix(rock, meadow, smoothstep(0.02, 0.19, material));
  albedo = mix(albedo, vec3(0.09, 0.17, 0.09), smoothstep(0.22, 0.39, material));
  albedo = mix(albedo, vec3(0.075, 0.17, 0.095) * (0.7 + 0.6 * grain), smoothstep(0.42, 0.59, material));

  // Old snow in the gullies of the highest ground.
  float snow = smoothstep(2400.0, 3050.0, height + (grain - 0.5) * 600.0) * smoothstep(0.45, 0.8, n.z);
  albedo = mix(albedo, vec3(0.90, 0.93, 0.98), snow * (1.0 - smoothstep(0.2, 0.4, material)));

  vec3 sunDir = direction(max(uSunAlt, 2.0), uSunAz);
  float baked = uSunAz < 180.0
    ? mix(shadows.r, shadows.g, smoothstep(105.0, 180.0, uSunAz))
    : mix(shadows.g, shadows.b, smoothstep(180.0, 255.0, uSunAz));
  vec3 sunColor = mix(vec3(1.25, 0.60, 0.32), vec3(1.15, 1.08, 0.95), smoothstep(0.0, 25.0, uSunAlt));
  vec3 light = sunColor * max(dot(n, sunDir), 0.0) * baked * smoothstep(-2.0, 5.0, uSunAlt);
  vec3 ambient = mix(vec3(0.12, 0.17, 0.31), vec3(0.48, 0.56, 0.72), day);
  ambient = mix(ambient, vec3(0.42, 0.32, 0.38), dusk * 0.6);
  light += ambient * (0.55 + 0.45 * n.z);
  float moonUp = smoothstep(-2.0, 5.0, uMoonAlt);
  light += vec3(0.16, 0.22, 0.36) * moonUp * uMoonLit * (1.0 - day) * max(dot(n, direction(max(uMoonAlt, 5.0), uMoonAz)), 0.0);
  vec3 lit = albedo * light;

  // Haze with distance, and mist lying low in the mornings.
  vec3 haze = horizonColor(day, dusk) * 0.95;
  lit = mix(lit, haze, 1.0 - exp(-away / 24000.0));
  float morning = exp(-pow((uSunAlt - 3.0) / 10.0, 2.0)) * step(uSunAz, 180.0);
  float mist = smoothstep(1100.0, 850.0, height) * smoothstep(400.0, 2500.0, away);
  mist *= smoothstep(0.35, 0.75, fbm(vec2(t.x * 7.0 - uTime * 0.006, t.y * 26.0)));
  lit = mix(lit, haze * 1.05, mist * (0.2 + 0.6 * morning));

  return vec4(lit, coverage);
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
    vec3 r = ray(t);
    float slope = -r.z / length(r.xy);
    float here = metres(data.r / data.b);
    vec2 hit = vec2(t.x, 2.0 * uHorizon - t.y);
    bool found = false;
    for (int i = 1; i <= 48; i++) {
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
    vec3 deep = mix(vec3(0.01, 0.025, 0.05), vec3(0.03, 0.22, 0.24), day);
    float fresnel = clamp(0.35 + 0.6 * pow(1.0 - clamp(slope * 2.0, 0.0, 1.0), 4.0), 0.0, 0.92);
    col = mix(col, mix(deep, mirrored, fresnel) + ripple.x * 0.025 * day, water);
  }

  color = vec4(col, 1.0);
}`;
