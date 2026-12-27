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
uniform float uMoonAlt;
uniform float uMoonLit;   // 0..1
out vec4 color;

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

// Height of a mountain ridge; "1 - abs" noise gives sharp summits.
float ridge(float x, float seed, float base, float height) {
  float v = 0.0, a = 0.55, f = 2.2;
  for (int i = 0; i < 6; i++) {
    float n = noise(vec2(x * f + seed, seed));
    v += a * (1.0 - abs(n * 2.0 - 1.0));
    a *= 0.48;
    f *= 2.1;
  }
  return base + height * (v - 0.55);
}

// A row of simple spruce shapes standing on the meadow.
float trees(vec2 p, float aspect, float ground) {
  float cell = floor(p.x * 38.0);
  float side = smoothstep(0.18, 0.46, abs(p.x / aspect - 0.5));
  float height = (0.05 + 0.13 * hash(vec2(cell, 3.0))) * side * step(0.35, hash(vec2(cell, 9.0)));
  float up = (p.y - ground + 0.02) / max(height, 0.001);
  float sway = 0.0012 * sin(uTime * 1.3 + cell) * up;
  float dx = abs((p.x + sway) * 38.0 - cell - 0.5) / 38.0;
  float width = (1.0 - up) * height * 0.22 * (0.75 + 0.25 * abs(fract(up * 7.0) - 0.5) * 2.0);
  return step(0.0, up) * step(up, 1.0) * step(dx, width);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2(uv.x * aspect, uv.y);

  float day = smoothstep(-8.0, 8.0, uSunAlt);
  float dusk = exp(-pow((uSunAlt - 1.0) / 6.0, 2.0));

  vec3 zenith = mix(vec3(0.020, 0.038, 0.095), vec3(0.16, 0.39, 0.74), day);
  vec3 horizon = mix(vec3(0.085, 0.135, 0.240), vec3(0.62, 0.77, 0.92), day);
  horizon = mix(horizon, vec3(0.98, 0.49, 0.26), dusk * 0.85);
  vec3 sky = mix(horizon, zenith, pow(clamp((uv.y - 0.3) / 0.7, 0.0, 1.0), 0.6));

  // Stars.
  vec2 grid = gl_FragCoord.xy / 3.0;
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
  sky = mix(sky, cloudColor, cloud * 0.65);

  vec3 col = sky;
  float light = mix(0.32 + 0.20 * uMoonLit * moonUp, 1.0, day);
  vec3 tint = mix(vec3(0.55, 0.68, 1.0), mix(vec3(1.0), vec3(1.15, 0.82, 0.68), dusk), day);
  float sunSide = clamp((uSun.x - 0.5) * 2.0, -1.0, 1.0);

  // Three ranges, far to near, fading into haze with distance.
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float base = 0.46 - 0.085 * k;
    float x = p.x * (0.75 + 0.2 * k) + k * 3.7;
    float h = ridge(x, 3.1 + k * 11.0, base, 0.34 - 0.08 * k);
    if (uv.y >= h + 1.5 / uSize.y) continue;

    float slope = (ridge(x + 0.006, 3.1 + k * 11.0, base, 0.34 - 0.08 * k) - h) / 0.006;
    // Crest shading follows the outline; lower down, slanting ribs and gullies take over.
    float depth = h - uv.y;
    vec2 q = vec2(p.x * 11.0 + depth * 22.0 * (noise(vec2(p.x * 2.5, k)) - 0.5), depth * 16.0 + k * 7.0);
    float relief = fbm(q + vec2(0.35 * (sunSide < 0.0 ? -1.0 : 1.0), 0.0)) - fbm(q);
    float crest = clamp(0.8 - slope * sunSide * 0.9, 0.45, 1.25);
    float face = mix(clamp(0.9 + relief * 1.4, 0.6, 1.3), crest, exp(-depth * 30.0));
    float detail = fbm(vec2(p.x * 9.0, uv.y * 22.0) + k * 9.0);
    vec3 rock = mix(vec3(0.20, 0.23, 0.29), vec3(0.09, 0.15, 0.12), k / 2.0) * (0.75 + 0.5 * detail);
    float snowLine = base + 0.075 - 0.02 * k + (detail - 0.5) * 0.12;
    float snow = smoothstep(snowLine, snowLine + 0.025, uv.y) * (1.0 - 0.45 * k);
    vec3 ground = mix(rock, vec3(0.88, 0.91, 0.96), snow) * face * light * tint;
    ground = mix(ground, horizon, 0.55 - 0.24 * k);
    col = mix(col, ground, smoothstep(h + 1.5 / uSize.y, h - 0.5 / uSize.y, uv.y));
  }

  // Meadow and trees in front.
  float meadow = 0.17 + 0.035 * sin(p.x * 2.1 + 1.0) + 0.012 * noise(vec2(p.x * 8.0, 0.0));
  if (uv.y < meadow) {
    float grass = fbm(vec2(p.x * 60.0, uv.y * 140.0)) * 0.5 + fbm(p * 7.0) * 0.5;
    col = mix(vec3(0.07, 0.17, 0.05), vec3(0.30, 0.44, 0.13), grass) * light * tint;
  }
  float spruce = trees(p, aspect, meadow);
  col = mix(col, vec3(0.025, 0.07, 0.045) * (0.6 + 0.4 * light) * tint, spruce);

  color = vec4(col, 1.0);
}`;
