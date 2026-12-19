uniform float uTime;
uniform float uIgnition;
uniform vec3 uOrigin;
uniform vec3 uDir;
uniform vec3 uUp;
uniform vec3 uRight;
uniform float uPixelRatio;
uniform float uParticleScale;

attribute float aOffset;
attribute vec3 aSeed;
attribute float aSpeed;
attribute float aScale;
attribute float aLayer; // 0 = core jet tongues, 1 = massive foreground billowing inferno, 2 = dorsal spine flames

varying float vAge;
varying float vLayer;
varying float vHeat;
varying float vRot;
varying float vTile;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 curlOffset(vec3 p) {
  return vec3(
    snoise(p),
    snoise(p + vec3(3.7, -1.9, 5.1)),
    snoise(p + vec3(-4.2, 2.8, -3.3))
  );
}

void main() {
  float charge = smoothstep(0.0, 0.16, uIgnition);
  float roar = smoothstep(0.08, 0.94, uIgnition);

  // Layer 2: Compact organic flames licking tightly along the dragon's dorsal spine ridge
  if (aLayer > 1.5) {
    float age = fract(uTime * mix(0.55, 1.05, roar) * aSpeed + aOffset);
    vec3 pos = position;
    pos.y += age * mix(0.38, 0.82, roar);
    pos.x += sin(uTime * 2.6 + aSeed.y * 6.28 + age * 3.0) * age * 0.16 + age * 0.08;
    pos.z += cos(uTime * 2.2 + aSeed.z * 6.28) * age * 0.14;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    float sz = aScale * mix(0.85, 1.55, pow(age, 0.65)) * mix(0.55, 1.02, roar);
    gl_PointSize = clamp(sz * (145.0 / max(1.5, -mv.z)) * uPixelRatio, 0.0, 145.0);

    vAge = age;
    vLayer = aLayer;
    vHeat = 0.72 * (1.0 - age * 0.65);
    vRot = (aSeed.z - 0.5) * 0.65 + sin(uTime * 1.8 + aOffset * 6.28) * 0.2;
    vTile = floor(fract(aSeed.x * 13.7) * 4.0);
    return;
  }

  float cycleSpeed = mix(0.45, 1.28, roar) * aSpeed;
  float age = fract(uTime * cycleSpeed + aOffset);

  float activeMask = (aLayer < 0.5)
    ? smoothstep(0.02, 0.22, uIgnition)
    : smoothstep(0.08, 0.34, uIgnition);

  // Extended roaring throw filling the entire lower-left foreground like a volcanic inferno
  float baseLen = (aLayer < 0.5) ? mix(0.5, 9.2, roar) : mix(0.9, 13.8, roar);
  float easedAge = 1.0 - pow(1.0 - age, 1.24);
  float dist = easedAge * baseLen * mix(0.76, 1.18, aSeed.x);

  float angle = aSeed.y * 6.2831853;
  float coneR = (aLayer < 0.5)
    ? (0.07 + pow(age, 1.25) * mix(0.28, 1.75, roar))
    : (0.14 + pow(age, 1.18) * mix(0.55, 3.85, roar));

  float radialRand = mix(0.12, 1.0, fract(aSeed.z * 7.31));
  if (aLayer < 0.5) radialRand *= 0.62;

  vec3 pos = uOrigin + uDir * dist + (uRight * cos(angle) + uUp * sin(angle)) * (coneR * radialRand);

  // Turbulent curl-noise billowing & chaotic fire wall expansion
  vec3 turb = curlOffset(pos * 0.38 - uDir * (uTime * 2.8) + vec3(0.0, -uTime * 0.75, aSeed.x * 4.5));
  float turbAmp = pow(age, 1.05) * mix(0.14, 1.85, roar);
  if (aLayer < 0.5) turbAmp *= 0.46;
  pos += turb * turbAmp;

  // Natural hot-air buoyancy lifting the outer flames in the lower-left foreground
  pos.y += pow(age, 2.05) * mix(0.15, 2.45, roar);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float sizeBase = aScale * uParticleScale;
  if (aLayer < 0.5) {
    sizeBase *= mix(0.65, 2.85, pow(age, 0.70)) * mix(0.32, 1.18, roar);
  } else {
    sizeBase *= mix(1.15, 5.15, pow(age, 0.76)) * mix(0.30, 1.28, roar);
  }

  float distScale = 210.0 / max(1.4, -mvPosition.z);
  gl_PointSize = clamp(sizeBase * distScale * uPixelRatio * activeMask, 0.0, 290.0);

  vAge = age;
  vLayer = aLayer;
  vHeat = clamp((1.0 - age * 0.82) * (1.0 - radialRand * 0.30) * (0.85 + 0.30 * roar), 0.0, 1.25);
  vRot = aSeed.z * 6.2831853 + uTime * (aSeed.x - 0.5) * mix(1.2, 2.8, age);
  vTile = floor(fract(aSeed.x * 11.3) * 4.0);
}
