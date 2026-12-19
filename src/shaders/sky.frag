uniform sampler2D uSkyTex;
uniform float uHasSkyTex;
uniform float uTime;
uniform float uIgnition;
uniform float uLightning;
uniform vec3 uLightningDir;

varying vec3 vWorldDir;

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
  float val = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    val += amp * noise2(p);
    p = rot * p * 2.02 + vec2(3.1, 1.7);
    amp *= 0.5;
  }
  return val;
}

void main() {
  vec3 dir = normalize(vWorldDir);

  // Seamless mirrored panorama mapping centered squarely behind the dragon (-Z)
  float az = atan(dir.x, -dir.z); // -PI..PI, 0 directly behind dragon
  float uRaw = az / 3.14159265;   // -1..1
  // Gently expand front 130 deg view to frame the 16:9 matte sky painting seamlessly, mirroring gracefully in orbit
  float uMirror = abs(fract((uRaw * 0.68 + 0.5) * 0.5) * 2.0 - 1.0);
  float v = clamp((dir.y + 0.24) / 0.86, 0.02, 0.98);

  // Slow organic drifting turbulence warping the matte-painted storm clouds alive
  float drift = fbm(vec2(uMirror * 4.5 + uTime * 0.015, v * 3.0 - uTime * 0.008));
  vec2 skyUv = clamp(vec2(uMirror + (drift - 0.5) * 0.028, v + (drift - 0.5) * 0.018), 0.005, 0.995);

  vec3 col;
  if (uHasSkyTex > 0.5) {
    col = texture2D(uSkyTex, skyUv).rgb;
    // Deepen moody dark-fantasy contrast slightly so bright flames & silhouette pop cleanly
    col = pow(max(col, vec3(0.0)), vec3(1.12)) * 0.92;
  } else {
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    col = mix(vec3(0.14, 0.07, 0.04), vec3(0.05, 0.07, 0.10), smoothstep(0.38, 0.78, h));
  }

  // Dynamic volcanic firelight washing across lower-left clouds & storm bellies as dragon roars
  vec3 fireDir = normalize(vec3(-0.62, -0.05, -0.78));
  float fireSpread = pow(max(0.0, dot(dir, fireDir)), 2.2);
  float cloudBelly = smoothstep(0.55, -0.15, dir.y);
  col += vec3(0.68, 0.20, 0.03) * fireSpread * cloudBelly * (0.16 + 0.72 * uIgnition) * (0.65 + 0.55 * drift);

  // Synced dramatic sheet-lightning burst illuminating storm clouds directly around the active bolt strike
  vec3 boltDir = normalize(uLightningDir);
  float boltGlow = pow(max(0.0, dot(dir, boltDir)), 2.2);
  float boltCore = pow(max(0.0, dot(dir, boltDir)), 12.0);
  float cloudRidge = 0.45 + 0.55 * drift;
  col += vec3(0.46, 0.66, 1.0) * uLightning * boltGlow * cloudRidge * 1.45;
  col += vec3(0.85, 0.92, 1.0) * uLightning * boltCore * 1.15;

  // Ground abyss dark transition below horizon
  col = mix(vec3(0.035, 0.02, 0.016), col, smoothstep(-0.26, -0.06, dir.y));

  gl_FragColor = vec4(col, 1.0);
}
