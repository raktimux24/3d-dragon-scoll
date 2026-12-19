uniform float uTime;
uniform float uIgnition;
uniform float uShellIndex; // 0 = white-hot inner core spine, 1 = blazing orange turbulent outer mantle

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vLen;
varying float vTurb;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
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
  float a = 0.54;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = m * p * 2.04 + vec2(2.3, 1.7);
    a *= 0.48;
  }
  return v;
}

void main() {
  float roar = smoothstep(0.06, 0.88, uIgnition);
  if (roar < 0.005) discard;

  // Seamless braided helical flame ribbons roaring out of the jaws
  float angle = vUv.x * 6.2831853;
  vec2 flowUv = vec2(sin(angle) * 1.45 + cos(angle) * 0.65, vLen * 4.8 - uTime * 5.6);
  float warp = fbm(flowUv * 1.3 + vec2(0.0, -uTime * 2.4));
  float n1 = fbm(flowUv * 2.1 + vec2(warp * 1.65, -uTime * 3.8));
  float n2 = fbm(flowUv * 4.6 - vec2(warp * 1.2, uTime * 6.2));
  float flame = mix(n1, n2, 0.44);

  // Soft cylindrical Fresnel edge fade so there is zero sharp tube seam
  float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float edge = pow(ndv, mix(1.35, 2.25, uShellIndex));

  // Taper smoothly into jaws (vLen -> 0) and dissolve organically into wisps at far end (vLen -> 1)
  float mouthFade = smoothstep(0.0, 0.055, vLen);
  float tailCut = 1.0 - smoothstep(mix(0.28, 0.16, uShellIndex), mix(0.95, 0.88, uShellIndex), vLen);
  float erode = smoothstep(0.30 + vLen * 0.36, 0.82, flame * (1.24 - vLen * 0.38));

  float mask = edge * mouthFade * tailCut * erode;
  if (mask < 0.01) discard;

  // Tight incandescent orange-gold inner tongue (calibrated so bloom glows cleanly without whiteout)
  float heat = clamp((1.0 - vLen * 0.90) * 0.68 + flame * 0.58 - uShellIndex * 0.28, 0.0, 1.15);
  vec3 cRed    = vec3(0.95, 0.03, 0.001);
  vec3 cOrange = vec3(1.00, 0.17, 0.003);
  vec3 cGold   = vec3(1.00, 0.56, 0.03);
  vec3 cWhite  = vec3(1.00, 0.92, 0.38);

  vec3 col = mix(cRed, cOrange, smoothstep(0.10, 0.42, heat));
  col = mix(col, cGold, smoothstep(0.40, 0.78, heat));
  col = mix(col, cWhite, smoothstep(0.76, 1.08, heat) * exp(-vLen * 3.0));

  float energy = (uShellIndex < 0.5)
    ? (1.15 + exp(-vLen * 4.2) * 1.10)
    : (0.85 + exp(-vLen * 3.0) * 0.45);

  float alpha = mask * roar * mix(0.68, 0.38, uShellIndex);
  gl_FragColor = vec4(col * energy, alpha);
}
