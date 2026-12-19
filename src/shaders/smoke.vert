uniform float uTime;
uniform float uIgnition;
uniform vec3 uOrigin;
uniform vec3 uDir;
uniform vec3 uUp;
uniform vec3 uRight;
uniform float uPixelRatio;

attribute float aOffset;
attribute vec3 aSeed;
attribute float aSpeed;
attribute float aScale;

varying float vAge;
varying float vRot;
varying float vSeed;
varying float vGlow;

void main() {
  float roar = smoothstep(0.05, 0.95, uIgnition);
  float age = fract(uTime * mix(0.18, 0.58, roar) * aSpeed + aOffset);

  float eased = 1.0 - pow(1.0 - age, 1.55);
  float dist = eased * mix(2.2, 13.8, roar) * mix(0.8, 1.15, aSeed.x);

  float ang = aSeed.y * 6.2831853;
  float coneR = 0.25 + pow(age, 1.1) * mix(0.95, 4.6, roar);
  vec3 pos = uOrigin + uDir * dist + (uRight * cos(ang) + uUp * sin(ang)) * coneR * mix(0.35, 1.0, aSeed.z);

  // Rising volcanic smoke curl
  pos.y += pow(age, 1.55) * mix(1.0, 4.4, roar);
  pos.x += sin(uTime * 0.7 + age * 4.5 + aSeed.x * 6.0) * age * 0.95;
  pos.z += cos(uTime * 0.6 + age * 3.2 + aSeed.y * 6.0) * age * 0.65 - 0.5;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float size = aScale * mix(1.1, 4.9, pow(age, 0.7)) * mix(0.38, 1.25, roar);
  gl_PointSize = clamp(size * (165.0 / max(1.5, -mvPosition.z)) * uPixelRatio, 0.0, 260.0);

  vAge = age;
  vRot = aSeed.z * 6.28 + uTime * (aSeed.x - 0.5) * 0.75;
  vSeed = aSeed.x * 9.1 + aOffset * 17.3;
  // Inner smoke puffs near fire stream catch fiery amber under-lighting
  vGlow = (1.0 - smoothstep(0.05, 0.78, age)) * roar * (1.0 - 0.45 * aSeed.z);
}
