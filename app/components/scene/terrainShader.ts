// The live mountain: a fragment shader that ray-marches a procedural mountain
// range at sunset. Everything is computed per pixel from noise, so there are
// no image files: ridged peaks with a dominant snow-capped summit, rock and
// snow lit by a low sun, valley mist, atmospheric haze, drifting clouds and
// stars, in the emblem's colours (sunset orange to magenta to violet night).
//
// WebGL 1 (GLSL ES 1.00) so it runs on every device that has WebGL at all.

export const VERTEX_SHADER = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 uRes;       // drawing-buffer size in pixels
uniform float uTime;     // seconds
uniform vec2 uLook;      // -1..1 pointer offset, eased
uniform float uFrame;    // 0 = hero framing, 1 = band framing (shorter strip)

const vec3 SUN = vec3(-0.42, 0.075, 0.905);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

const mat2 ROT = mat2(0.8, -0.6, 0.6, 0.8);

// Ridged multifractal: sharp crests, soft valleys. 'octaves' trades detail for speed.
float ridged(vec2 p, int octaves) {
  float sum = 0.0;
  float amp = 0.5;
  float weight = 1.0;
  for (int i = 0; i < 9; i++) {
    if (i >= octaves) break;
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    n *= n;
    sum += amp * n * weight;
    weight = clamp(n * 1.35, 0.0, 1.0);
    p = ROT * p * 2.03;
    amp *= 0.5;
  }
  return sum;
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * noise(p);
    p = ROT * p * 2.02;
    amp *= 0.5;
  }
  return sum;
}

// Height of the land at world position p (x across, y away from the viewer).
float terrain(vec2 p, int octaves) {
  float h = ridged(p * 0.032, octaves) * 17.0 - 3.0;
  // The summit: one dominant snow peak, framed like the emblem's.
  vec2 d = (p - vec2(6.0, 92.0)) * vec2(1.0, 0.85);
  float peak = exp(-dot(d, d) / 520.0);
  h += 30.0 * peak + ridged(p * 0.11, 3) * 4.0 * peak;
  // Shoulder ranges either side.
  vec2 l = p - vec2(-58.0, 120.0);
  vec2 r = p - vec2(64.0, 118.0);
  h += 14.0 * exp(-dot(l, l) / 900.0) + 12.0 * exp(-dot(r, r) / 800.0);
  // A wide valley in front, so the peak rises out of mist.
  h -= 9.0 * smoothstep(70.0, 10.0, p.y) * exp(-(p.x * p.x) / 2600.0);
  return h;
}

float march(vec3 ro, vec3 rd) {
  float t = 2.0;
  for (int i = 0; i < 150; i++) {
    vec3 p = ro + rd * t;
    float gap = p.y - terrain(p.xz, 6);
    if (gap < 0.0015 * t || t > 420.0) break;
    t += gap * 0.42;
  }
  return t;
}

vec3 normalAt(vec3 p, float t) {
  float e = 0.0016 * t + 0.02;
  float hx = terrain(p.xz + vec2(e, 0.0), 9) - terrain(p.xz - vec2(e, 0.0), 9);
  float hz = terrain(p.xz + vec2(0.0, e), 9) - terrain(p.xz - vec2(0.0, e), 9);
  return normalize(vec3(-hx, 2.0 * e, -hz));
}

float softShadow(vec3 ro, vec3 rd) {
  float res = 1.0;
  float t = 0.6;
  for (int i = 0; i < 28; i++) {
    vec3 p = ro + rd * t;
    float gap = p.y - terrain(p.xz, 5);
    res = min(res, 9.0 * gap / t);
    if (res < 0.02 || t > 120.0) break;
    t += clamp(gap * 0.6, 0.4, 8.0);
  }
  return clamp(res, 0.0, 1.0);
}

vec3 skyColor(vec3 rd) {
  float y = max(rd.y, 0.0);
  float s = max(dot(rd, SUN), 0.0);
  // Horizon sunset to violet night, as in the emblem.
  vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(0.85, 0.12, 0.42), smoothstep(0.0, 0.05, y));
  col = mix(col, vec3(0.3, 0.07, 0.45), smoothstep(0.03, 0.14, y));
  col = mix(col, vec3(0.06, 0.025, 0.14), smoothstep(0.1, 0.3, y));
  col = mix(col, vec3(0.012, 0.008, 0.03), smoothstep(0.28, 0.6, y));
  // The sun and its glow.
  col += vec3(1.0, 0.62, 0.22) * pow(s, 260.0) * 3.0;
  col += vec3(1.0, 0.45, 0.2) * pow(s, 22.0) * 0.5;
  col += vec3(0.9, 0.2, 0.45) * pow(s, 5.0) * 0.12;
  // Drifting clouds, lit from below by the sunset.
  if (rd.y > 0.0) {
    vec2 cp = rd.xz / (rd.y + 0.06) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
    float c = fbm(cp * 0.55 + fbm(cp * 0.3 + uTime * 0.008) * 0.8);
    c = smoothstep(0.42, 0.82, c) * smoothstep(0.0, 0.08, rd.y) * (1.0 - smoothstep(0.3, 0.62, rd.y));
    vec3 cc = mix(vec3(0.55, 0.14, 0.38), vec3(1.0, 0.58, 0.34), pow(s, 3.0) * 0.8 + (1.0 - smoothstep(0.0, 0.2, rd.y)) * 0.5);
    col = mix(col, cc * 0.75, c * 0.6);
  }
  // Stars where the sky is dark.
  vec2 sp = rd.xz / (rd.y + 0.35) * 180.0;
  vec2 cell = floor(sp);
  float star = step(0.9965, hash(cell));
  float twinkle = 0.55 + 0.45 * sin(uTime * (1.5 + hash(cell + 3.1) * 3.0) + hash(cell) * 40.0);
  float dist = length(fract(sp) - 0.5);
  col += vec3(1.0, 0.95, 1.0) * star * twinkle * smoothstep(0.32, 0.0, dist) * smoothstep(0.32, 0.6, y) * 1.4;
  return col;
}

vec3 shade(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  vec3 n = normalAt(p, t);
  float h = p.y;
  // Materials: dark forest low, violet-grey rock, snow on high, gentle slopes.
  vec3 rock = mix(vec3(0.085, 0.07, 0.1), vec3(0.16, 0.12, 0.15), noise(p.xz * 0.9));
  vec3 forest = vec3(0.018, 0.04, 0.03);
  float forestMix = smoothstep(9.0, 3.0, h) * smoothstep(0.55, 0.8, n.y);
  vec3 albedo = mix(rock, forest, forestMix);
  float snowLine = 13.0 + fbm(p.xz * 0.12) * 7.0;
  float snow = smoothstep(snowLine, snowLine + 4.0, h) * smoothstep(0.42, 0.72, n.y);
  albedo = mix(albedo, vec3(0.82, 0.8, 0.92), snow);

  float sh = softShadow(p + n * 0.15, SUN);
  float diff = clamp(dot(n, SUN), 0.0, 1.0) * sh;
  float skyAmb = 0.5 + 0.5 * n.y;
  float back = clamp(dot(n, normalize(vec3(-SUN.x, 0.0, -SUN.z))), 0.0, 1.0);
  vec3 light = vec3(1.25, 0.58, 0.36) * diff * 1.6;          // low sunset sun
  light += vec3(0.24, 0.11, 0.34) * skyAmb * 0.5;            // violet sky light
  light += vec3(0.45, 0.1, 0.3) * back * 0.12;               // magenta bounce
  vec3 col = albedo * light;
  // Rim of light where the sun grazes crests.
  float rim = pow(clamp(1.0 - dot(n, -rd), 0.0, 1.0), 4.0) * clamp(dot(rd, SUN) + 0.4, 0.0, 1.0);
  col += vec3(1.0, 0.55, 0.3) * rim * 0.35 * (0.4 + snow);
  return col;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

  // Camera: slow drift, a touch of pointer parallax.
  float drift = uTime * 0.035;
  vec3 ro = vec3(sin(drift) * 7.0 + uLook.x * 2.5, 9.5 + uLook.y * 0.8 - uFrame * 1.5, -18.0 + cos(drift * 0.7) * 3.0);
  ro.y = max(ro.y, terrain(ro.xz, 4) + 4.0);
  vec3 target = vec3(4.0 + uLook.x * 4.0, 16.0 - uFrame * 4.0, 92.0);
  vec3 fw = normalize(target - ro);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + (uv.y + 0.08) * up + 1.55 * fw);

  vec3 col;
  float t = march(ro, rd);
  vec3 sky = skyColor(rd);
  if (t < 420.0) {
    col = shade(ro, rd, t);
    // Aerial perspective: distance turns the land into sunset haze.
    vec3 haze = mix(skyColor(normalize(vec3(rd.x, 0.03, rd.z))), vec3(0.08, 0.03, 0.14), 0.45);
    float fogAmt = 1.0 - exp(-0.0000042 * t * t);
    col = mix(col, haze, fogAmt);
    // Valley mist that drifts slowly.
    vec3 p = ro + rd * t;
    float mist = exp(-max(p.y - 1.0, 0.0) * 0.35) * smoothstep(0.25, 0.75, fbm(p.xz * 0.045 + vec2(uTime * 0.03, 0.0)));
    col = mix(col, vec3(0.32, 0.13, 0.34), clamp(mist * 0.5, 0.0, 0.5));
  } else {
    col = sky;
  }

  col = aces(col * 0.82);
  col = pow(col, vec3(0.4545));
  // Soft vignette so page content reads on top.
  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.6 + 0.4 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.22);
  col *= mix(1.0, 0.7, smoothstep(0.55, 1.0, q.y));         // darker top, under the header
  gl_FragColor = vec4(col, 1.0);
}
`;
