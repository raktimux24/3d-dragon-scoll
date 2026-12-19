uniform float uTime;
uniform float uIgnition;

varying float vAge;
varying float vRot;
varying float vSeed;
varying float vGlow;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  float s = sin(vRot);
  float c = cos(vRot);
  vec2 ruv = mat2(c, -s, s, c) * uv;

  float cloud = fbm(ruv * 3.1 + vec2(vSeed, -uTime * 0.25));
  float mask = smoothstep(0.18, 0.85, pow(1.0 - r, 1.35) * (0.45 + cloud * 1.1));
  if (mask < 0.01) discard;

  float fade = smoothstep(0.0, 0.14, vAge) * (1.0 - smoothstep(0.58, 1.0, vAge));
  float alpha = mask * fade * mix(0.03, 0.14, smoothstep(0.0, 0.65, uIgnition));

  vec3 darkAsh = vec3(0.08, 0.075, 0.08);
  vec3 emberGlow = vec3(0.75, 0.24, 0.045);
  // Smoke glows from beneath/edges where fire illuminates it
  float rim = smoothstep(0.32, 0.85, cloud) * vGlow;
  vec3 col = mix(darkAsh, emberGlow, clamp(rim * 0.92, 0.0, 0.78));

  gl_FragColor = vec4(col, alpha);
}
